using System.Text.Json;
using System.Text.RegularExpressions;
using TestingStudio.Application;

namespace TestingStudio.Infrastructure;

public sealed partial class ArtifactStore(EngineOptions options)
{
    private const int MaximumArtifactBytes = 4 * 1024 * 1024;
    private string RunsRoot => Path.Combine(options.Root, "artifacts", "runs");

    public bool EngineAvailable => Directory.Exists(options.Root) &&
        File.Exists(Path.Combine(options.Root, "package.json")) &&
        File.Exists(Path.Combine(options.Root, "src", "cli.mjs")) &&
        File.Exists(Path.Combine(options.Root, "src", "replay.mjs"));

    public async Task<IReadOnlyList<RunOverview>> ListAsync(CancellationToken cancellationToken)
    {
        if (!Directory.Exists(RunsRoot) || IsLink(RunsRoot)) return [];
        var results = new List<RunOverview>();
        foreach (var dir in Directory.EnumerateDirectories(RunsRoot)
            .OrderByDescending(dir => Path.GetFileName(dir), StringComparer.Ordinal).Take(200))
        {
            cancellationToken.ThrowIfCancellationRequested();
            var id = Path.GetFileName(dir)!;
            if (!CommandPolicy.IsRunId(id)) continue;
            try
            {
                var detail = await ReadAsync(id, cancellationToken);
                if (detail is not null) results.Add(Overview(detail));
            }
            catch (Exception ex) when (ex is IOException or UnauthorizedAccessException or JsonException)
            {
                // In-progress, unreadable or malformed results remain unavailable.
            }
        }
        return results;
    }

    public async Task<RunDetail?> ReadAsync(string id, CancellationToken cancellationToken)
    {
        var dir = RunDirectory(id);
        if (dir is null) return null;
        var file = Path.Combine(dir, "summary.json");
        if (!File.Exists(file) || IsLink(file)) return null;
        var raw = await ReadBoundedAsync(file, cancellationToken);
        using var document = JsonDocument.Parse(raw);
        if (document.RootElement.ValueKind != JsonValueKind.Object)
            throw new JsonException("Summary must be an object.");
        JsonElement? delivery = null;
        var latest = Directory.EnumerateFiles(dir, "delivery-*.json")
            .Where(file => !IsLink(file)).OrderByDescending(file => file, StringComparer.Ordinal).FirstOrDefault();
        if (latest is not null)
        {
            using var receipt = JsonDocument.Parse(await ReadBoundedAsync(latest, cancellationToken));
            if (receipt.RootElement.ValueKind == JsonValueKind.Object) delivery = receipt.RootElement.Clone();
        }
        return new RunDetail(id, document.RootElement.Clone(), ProjectSpecs(dir).Length > 0 || SpecPath(dir) is not null, delivery);
    }

    public async Task<string?> ReadSpecAsync(string id, CancellationToken cancellationToken)
    {
        var dir = RunDirectory(id);
        if (dir is null) return null;
        var project = ProjectSpecs(dir);
        if (project.Length > 0)
        {
            var sections = new List<string>();
            var total = 0;
            foreach (var file in project)
            {
                var content = await ReadBoundedAsync(file, cancellationToken);
                total += content.Length;
                if (total > MaximumArtifactBytes) throw new IOException("Project source exceeds size limit.");
                sections.Add("// tests/" + Path.GetFileName(file) + "\n" + content);
            }
            return string.Join("\n\n", sections);
        }
        var spec = SpecPath(dir);
        return spec is null ? null : await ReadBoundedAsync(spec, cancellationToken);
    }

    public async Task<Dictionary<string, string>?> ReadProjectAsync(string id, CancellationToken cancellationToken)
    {
        var detail = await ReadAsync(id, cancellationToken);
        if (detail is null || String(detail.Summary, "status") != "accepted") return null;
        var project = Path.Combine(RunsRoot, id, "playwright-project");
        if (!Directory.Exists(project) || IsLink(project) || IsLink(Path.Combine(options.Root, "artifacts"))) return null;
        var cases = Array(Property(Property(detail.Summary, "plan"), "cases"))
            .Select(item => String(item, "id")).ToArray();
        if (cases.Length is < 1 or > 8 || cases.Distinct().Count() != cases.Length ||
            cases.Any(item => item is null || !SpecNamePattern().IsMatch(item + ".spec.ts"))) return null;
        var names = new List<string>
        {
            "package.json", "playwright.config.ts", "README.md", "manifest.json",
            "fixtures/expert-register.html", "fixtures/expert-register.fixture.ts",
            "pages/expert-register.page.ts", "steps/expert.steps.ts", "assertions/expert.assertions.ts"
        };
        var workflows = Path.Combine(project, "workflows");
        if (Directory.Exists(workflows))
        {
            if (IsLink(workflows)) throw new IOException("Linked project directory.");
            names.Add("workflows/expert.workflow.ts");
        }
        foreach (var item in cases)
        {
            names.Add("tests/" + item + ".spec.ts");
            names.Add("test-data/" + item + ".json");
        }
        var result = new Dictionary<string, string>(StringComparer.Ordinal);
        long total = 0;
        foreach (var name in names)
        {
            cancellationToken.ThrowIfCancellationRequested();
            var file = Path.Combine(project, name);
            if (IsLink(Path.GetDirectoryName(file)!) || IsLink(file)) throw new IOException("Linked project file.");
            var content = await ReadBoundedAsync(file, cancellationToken);
            total += content.Length;
            if (total > MaximumArtifactBytes) throw new IOException("Project exceeds size limit.");
            result.Add(name, content);
        }
        return result;
    }

    private string? RunDirectory(string id)
    {
        if (!CommandPolicy.IsRunId(id)) throw new ArgumentException("Invalid run ID.");
        var dir = Path.Combine(RunsRoot, id);
        return Directory.Exists(dir) && !IsLink(RunsRoot) && !IsLink(dir) ? dir : null;
    }

    private static bool IsLink(string path) =>
        (File.GetAttributes(path) & FileAttributes.ReparsePoint) != 0;

    [GeneratedRegex(@"^T[0-9]{2}\.spec\.ts\z", RegexOptions.CultureInvariant)]
    private static partial Regex SpecNamePattern();

    private static string[] ProjectSpecs(string dir)
    {
        var project = Path.Combine(dir, "playwright-project");
        var tests = Path.Combine(project, "tests");
        if (!Directory.Exists(project) || IsLink(project) || !Directory.Exists(tests) || IsLink(tests)) return [];
        return Directory.EnumerateFiles(tests, "*.spec.ts")
            .Where(file => SpecNamePattern().IsMatch(Path.GetFileName(file)) && !IsLink(file))
            .OrderBy(file => file, StringComparer.Ordinal).Take(8).ToArray();
    }

    private static string? SpecPath(string dir)
    {
        var folder = Path.Combine(dir, "playwright");
        var file = Path.Combine(folder, "accepted.spec.ts");
        return Directory.Exists(folder) && !IsLink(folder) && File.Exists(file) && !IsLink(file) ? file : null;
    }

    private static async Task<string> ReadBoundedAsync(string file, CancellationToken cancellationToken)
    {
        await using var stream = new FileStream(file, FileMode.Open, FileAccess.Read, FileShare.ReadWrite, 4096, true);
        if (stream.Length > MaximumArtifactBytes) throw new IOException("Artifact exceeds size limit.");
        using var reader = new StreamReader(stream);
        var buffer = new char[MaximumArtifactBytes + 1];
        var count = await reader.ReadBlockAsync(buffer.AsMemory(), cancellationToken);
        if (count > MaximumArtifactBytes) throw new IOException("Artifact exceeds size limit.");
        return new string(buffer, 0, count);
    }

    private static RunOverview Overview(RunDetail detail)
    {
        var summary = detail.Summary;
        var totals = Property(summary, "totals");
        var checks = Property(summary, "checks");
        if (checks.ValueKind != JsonValueKind.Object)
            checks = Array(Property(summary, "suiteAttempts"))
                .Select(x => Property(x, "checks"))
                .LastOrDefault(x => x.ValueKind == JsonValueKind.Object);
        var baseline = Array(Property(checks, "baseline"));
        var mutations = Array(Property(checks, "mutations"));
        return new RunOverview(
            detail.Id, String(summary, "status") ?? "unknown",
            String(summary, "mode") ?? "AI workflow",
            Array(Property(summary, "usage")).Select(x => String(x, "model")).FirstOrDefault(),
            (int)Number(totals, "calls"), Number(totals, "elapsedMs") / 1000d, Number(totals, "total"),
            baseline.Count(x => Property(x, "passed").ValueKind == JsonValueKind.True), baseline.Length,
            mutations.Count(x => Property(x, "killed").ValueKind == JsonValueKind.True), mutations.Length,
            detail.HasSpec);
    }

    private static JsonElement Property(JsonElement value, string name) =>
        value.ValueKind == JsonValueKind.Object && value.TryGetProperty(name, out var property) ? property : default;
    private static string? String(JsonElement value, string name) =>
        Property(value, name) is { ValueKind: JsonValueKind.String } property ? property.GetString() : null;
    private static long Number(JsonElement value, string name) =>
        Property(value, name) is { ValueKind: JsonValueKind.Number } property && property.TryGetInt64(out var number) ? number : 0;
    private static JsonElement[] Array(JsonElement value) =>
        value.ValueKind == JsonValueKind.Array ? value.EnumerateArray().ToArray() : [];
}
