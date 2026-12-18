using System.Text.RegularExpressions;

namespace TestingStudio.Application;

public static partial class CommandPolicy
{
    [GeneratedRegex(@"^\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}-\d{3}Z\z", RegexOptions.CultureInvariant)]
    private static partial Regex RunIdPattern();

    [GeneratedRegex(@"^[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}\z", RegexOptions.CultureInvariant)]
    private static partial Regex FolderPattern();

    [GeneratedRegex(@"^(con|prn|aux|nul|com[0-9]|lpt[0-9])\z", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant)]
    private static partial Regex ReservedFolderPattern();

    private static void AddOutputFolder(List<string> args, string? folder)
    {
        if (folder is null) return;
        if (!FolderPattern().IsMatch(folder) || ReservedFolderPattern().IsMatch(folder))
            throw new ArgumentException("Output folder must be a simple non-reserved name (letters, numbers, dash or underscore).");
        args.AddRange(["--output-folder", folder]);
    }

    public static bool IsRunId(string? value) => value is not null && RunIdPattern().IsMatch(value);

    public static string[] BuildArguments(CommandRequest request, EngineOptions options)
    {
        if (request.Destination is not null && (request.OutputFolder is not null || request.Operation is not ("generate" or "self-test" or "export")))
            throw new ArgumentException("Destination is only valid for generation, self-test and export.");
        if (request.PlannedRunId is not null && (request.Operation is not ("generate" or "self-test") || !IsRunId(request.PlannedRunId)))
            throw new ArgumentException("Invalid planned run ID.");
        if (request.Destination is not null && request.Operation != "export" && request.PlannedRunId is null)
            throw new ArgumentException("A planned run ID is required for a destination.");
        switch (request.Operation)
        {
            case "generate":
                var model = request.Model ?? options.Models.FirstOrDefault() ?? throw new ArgumentException("No approved model configured.");
                var reviewModel = request.ReviewModel ?? model;
                ValidateModel(model, options);
                ValidateModel(reviewModel, options);
                if (request.Requirement?.Length > 500)
                    throw new ArgumentException("Requirement must be 500 characters or fewer.");
                if (request.RunId is not null || request.Headed || request.SlowMo is not null)
                    throw new ArgumentException("Replay parameters are not valid for generation.");
                var generate = new List<string> { "src/cli.mjs", "--model", model, "--review-model", reviewModel };
                if (!string.IsNullOrWhiteSpace(request.Requirement))
                    generate.AddRange(["--requirement", request.Requirement]);
                AddOutputFolder(generate, request.OutputFolder);
                if (request.PlannedRunId is not null) generate.AddRange(["--run-id", request.PlannedRunId]);
                return [.. generate];

            case "self-test":
                if (request.Model is not null || request.ReviewModel is not null ||
                    request.Requirement is not null || request.RunId is not null ||
                    request.Headed || request.SlowMo is not null)
                    throw new ArgumentException("Self-test does not take additional parameters.");
                var selfTest = new List<string> { "src/cli.mjs", "--self-test" };
                AddOutputFolder(selfTest, request.OutputFolder);
                if (request.PlannedRunId is not null) selfTest.AddRange(["--run-id", request.PlannedRunId]);
                return [.. selfTest];

            case "replay":
            case "export":
                if (!IsRunId(request.RunId))
                    throw new ArgumentException("Select an exact run ID.");
                if (request.Model is not null || request.ReviewModel is not null || request.Requirement is not null)
                    throw new ArgumentException("Model parameters are not valid for replay or export.");
                if (request.SlowMo is < 0 or > 3000)
                    throw new ArgumentException("Slow motion must be 0–3000ms.");
                if (request.Operation == "export" && (request.Headed || request.SlowMo is not null))
                    throw new ArgumentException("Export does not launch a browser.");
                var replay = new List<string> { "src/replay.mjs", "--run", request.RunId! };
                if (request.Operation == "export")
                {
                    replay.Add("--export-only");
                    AddOutputFolder(replay, request.OutputFolder);
                }
                else if (request.OutputFolder is not null)
                    throw new ArgumentException("Output folder is only valid for export or generation.");
                if (request.Headed)
                    replay.Add("--headed");
                if (request.SlowMo is int ms)
                    replay.AddRange(["--slow-mo", ms.ToString(System.Globalization.CultureInfo.InvariantCulture)]);
                return [.. replay];

            default:
                throw new ArgumentException("Unsupported operation.");
        }
    }

    private static void ValidateModel(string? model, EngineOptions options)
    {
        if (model is not null && !options.Models.Contains(model, StringComparer.Ordinal))
            throw new ArgumentException("Select an approved model.");
    }
}
