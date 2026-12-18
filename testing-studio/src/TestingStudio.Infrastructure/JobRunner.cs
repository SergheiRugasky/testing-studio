using System.Diagnostics;
using System.Globalization;
using System.Threading.Channels;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;
using TestingStudio.Application;
using TestingStudio.Infrastructure.Persistence;

namespace TestingStudio.Infrastructure;

public sealed class JobRunner(EngineOptions options, ArtifactStore artifacts, OutputDirectories directories, IJobUpdates updates, ILogger<JobRunner> logger, RunPersistence persistence)
    : BackgroundService
{
    private sealed class Job(string operation, string[] arguments, string? destination, string? outputPath, string? runId)
    {
        public string Id { get; } = Guid.NewGuid().ToString("N");
        public string Operation { get; } = operation;
        public string? RunId { get; } = runId;
        public string[] Arguments { get; } = arguments;
        public DateTimeOffset Started { get; } = DateTimeOffset.UtcNow;
        public DateTimeOffset? Finished { get; set; }
        public string State { get; set; } = "queued";
        public int? ExitCode { get; set; }
        public long Revision { get; set; }
        public long Sequence { get; set; }
        public Queue<LogLine> Lines { get; } = new();
        public CancellationTokenSource Cancellation { get; } = new();
        public JobSnapshot Snapshot() => new(Id, Operation, State, Started, Finished, ExitCode, Revision, Lines.ToArray(), destination, outputPath);
    }

    private readonly object gate = new();
    private readonly Channel<Job> queue = Channel.CreateBounded<Job>(1);
    private Job? current;
    public JobSnapshot? Current { get { lock (gate) return current?.Snapshot(); } }

    public async Task<JobSnapshot> StartAsync(CommandRequest request, CancellationToken cancellationToken)
    {
        if (!artifacts.EngineAvailable) throw new InvalidOperationException("Engine directory is not available.");
        if (request.Operation is ("generate" or "self-test") &&
            request.PlannedRunId is null && request.Destination is null)
            request = request with
            {
                PlannedRunId = DateTimeOffset.UtcNow.ToString("yyyy-MM-dd'T'HH-mm-ss-fff'Z'", CultureInfo.InvariantCulture)
            };

        var args = CommandPolicy.BuildArguments(request, options);
        string? destination = null;
        string? outputPath = null;
        if (request.Destination is not null)
        {
            var validated = directories.Validate(request.Destination, request.Operation == "export" ? request.RunId! : request.PlannedRunId!);
            destination = validated.Directory;
            outputPath = validated.Output;
            args = [.. args, "--destination", destination, "--approved-root", validated.Root];
        }
        if (request.Operation is "replay" or "export")
        {
            var detail = await artifacts.ReadAsync(request.RunId!, cancellationToken);
            if (detail is null || !detail.Summary.TryGetProperty("status", out var state) ||
                state.ValueKind != System.Text.Json.JsonValueKind.String || state.GetString() != "accepted")
                throw new ArgumentException("Only accepted runs can be replayed or exported.");
        }
        JobSnapshot snapshot;
        lock (gate)
        {
            if (current is { State: "blocked" })
                throw new InvalidOperationException("Previous process termination was not verified. Inspect processes and restart Studio.");
            if (current is { State: "queued" or "running" or "cancelling" })
                throw new InvalidOperationException("A job is already active.");
            var job = new Job(request.Operation, args, destination, outputPath, request.PlannedRunId);
            if (!queue.Writer.TryWrite(job))
            {
                job.Cancellation.Dispose();
                throw new InvalidOperationException("Execution queue is busy.");
            }
            current = job;
            snapshot = job.Snapshot();
        }
        await PublishAsync(snapshot);
        return snapshot;
    }

    public async Task<bool> CancelAsync(string id)
    {
        JobSnapshot snapshot;
        lock (gate)
        {
            var job = current;
            if (job is null || job.State is not ("queued" or "running") || job.Id != id) return false;
            job.State = "cancelling";
            job.Revision++;
            job.Cancellation.Cancel();
            snapshot = job.Snapshot();
        }
        await PublishAsync(snapshot);
        return true;
    }

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        await foreach (var job in queue.Reader.ReadAllAsync(stoppingToken))
            await RunAsync(job, stoppingToken);
    }

    private async Task RunAsync(Job job, CancellationToken stoppingToken)
    {
        using var linked = CancellationTokenSource.CreateLinkedTokenSource(stoppingToken, job.Cancellation.Token);
        using var process = new Process
        {
            StartInfo = new ProcessStartInfo
            {
                FileName = "node",
                WorkingDirectory = options.Root,
                UseShellExecute = false,
                RedirectStandardOutput = true,
                RedirectStandardError = true,
                CreateNoWindow = true,
                StandardOutputEncoding = System.Text.Encoding.UTF8,
                StandardErrorEncoding = System.Text.Encoding.UTF8
            }
        };
        // The engine and its agent processes do not need database credentials.
        process.StartInfo.Environment.Remove("ConnectionStrings__TestingStudio");
        process.StartInfo.Environment.Remove("ConnectionStrings:TestingStudio");
        foreach (var argument in job.Arguments) process.StartInfo.ArgumentList.Add(argument);
        bool started = false;
        bool freshRun = false;
        int? exitCode = null;
        string finalState;
        Task output = Task.CompletedTask;
        Task errors = Task.CompletedTask;
        try
        {
            linked.Token.ThrowIfCancellationRequested();
            await ChangeStateAsync(job, "running");
            linked.Token.ThrowIfCancellationRequested();
            if (job.RunId is not null)
            {
                var runDirectory = Path.Combine(options.Root, "artifacts", "runs", job.RunId);
                if (Path.Exists(runDirectory))
                    throw new InvalidOperationException("Run ID already exists; choose a new run.");
                freshRun = true;
            }
            started = process.Start();
            if (!started) throw new InvalidOperationException("Node could not be started.");
            output = DrainAsync(job, process.StandardOutput, "stdout");
            errors = DrainAsync(job, process.StandardError, "stderr");
            await process.WaitForExitAsync(linked.Token);
            exitCode = process.ExitCode;
            finalState = linked.IsCancellationRequested ? "cancelled" : exitCode == 0 ? "completed" : "failed";
        }
        catch (OperationCanceledException) when (linked.IsCancellationRequested)
        {
            finalState = "cancelled";
            if (started && !await StopProcessAsync(process, job)) finalState = "blocked";
        }
        catch (Exception exception)
        {
            finalState = "failed";
            await AppendAsync(job, "stderr", exception.Message);
            if (started && !await StopProcessAsync(process, job)) finalState = "blocked";
        }
        try { await Task.WhenAll(output, errors).WaitAsync(TimeSpan.FromSeconds(5)); }
        catch (Exception ex) { logger.LogWarning(ex, "Unable to drain process output completely."); }
        if (started && freshRun && job.RunId is not null && finalState is ("completed" or "failed"))
        {
            using var timeout = CancellationTokenSource.CreateLinkedTokenSource(stoppingToken);
            timeout.CancelAfter(TimeSpan.FromSeconds(10));
            try
            {
                await AppendAsync(job, "stdout", await persistence.PersistAsync(job.RunId, timeout.Token));
            }
            catch (Exception exception)
            {
                logger.LogWarning("Run metadata persistence failed for {RunId} ({ErrorType}).",
                    job.RunId, exception.GetType().Name);
                await AppendAsync(job, "stderr", "PostgreSQL persistence failed; run artifacts remain on disk.");
            }
        }

        JobSnapshot result;
        lock (gate)
        {
            job.ExitCode = exitCode;
            job.State = finalState;
            job.Finished = DateTimeOffset.UtcNow;
            job.Revision++;
            result = job.Snapshot();
            job.Cancellation.Dispose();
        }
        await PublishAsync(result);
    }

    private async Task<bool> StopProcessAsync(Process process, Job job)
    {
        try
        {
            if (!process.HasExited) process.Kill(entireProcessTree: true);
            await process.WaitForExitAsync().WaitAsync(TimeSpan.FromSeconds(10));
            return true;
        }
        catch (Exception ex)
        {
            logger.LogWarning(ex, "Process-tree termination could not be verified.");
            await AppendAsync(job, "stderr", "Process termination could not be verified; inspect the local process tree.");
            return false;
        }
    }

    private async Task DrainAsync(Job job, StreamReader reader, string stream)
    {
        while (await reader.ReadLineAsync() is { } line)
            await AppendAsync(job, stream, line);
    }

    private async Task AppendAsync(Job job, string stream, string line)
    {
        JobSnapshot snapshot;
        lock (gate)
        {
            var clean = new string(line.Take(4000).Select(c => char.IsControl(c) && c != '\t' ? ' ' : c).ToArray());
            job.Lines.Enqueue(new LogLine(++job.Sequence, DateTimeOffset.UtcNow, stream, clean));
            while (job.Lines.Count > 250) job.Lines.Dequeue();
            job.Revision++;
            snapshot = job.Snapshot();
        }
        await PublishAsync(snapshot);
    }

    private async Task ChangeStateAsync(Job job, string state)
    {
        JobSnapshot snapshot;
        lock (gate)
        {
            if (job.State != "cancelling") job.State = state;
            job.Revision++;
            snapshot = job.Snapshot();
        }
        await PublishAsync(snapshot);
    }

    private async Task PublishAsync(JobSnapshot snapshot)
    {
        try { await updates.PublishAsync(snapshot); }
        catch (Exception ex) { logger.LogDebug(ex, "Could not publish job update."); }
    }
}
