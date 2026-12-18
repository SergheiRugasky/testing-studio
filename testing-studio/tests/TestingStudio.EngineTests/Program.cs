using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using TestingStudio.Application;
using TestingStudio.Infrastructure;
using TestingStudio.Infrastructure.Persistence;

var root = Path.Combine(Path.GetTempPath(), "testing-studio-" + Guid.NewGuid().ToString("N"));
Directory.CreateDirectory(root);
try
{
    var options = new EngineOptions(root, ["approved-model"]);
    Check(CommandPolicy.BuildArguments(new("generate", Model: "approved-model"), options)
        .SequenceEqual(["src/cli.mjs", "--model", "approved-model", "--review-model", "approved-model"]), "Generate arguments");
    Reject(() => CommandPolicy.BuildArguments(new("shell"), options));
    Reject(() => CommandPolicy.BuildArguments(new("generate", Model: "unexpected-model"), options));
    Reject(() => CommandPolicy.BuildArguments(new("replay", RunId: "../../secret"), options));
    Reject(() => CommandPolicy.BuildArguments(new("self-test", Headed: true), options));
    Reject(() => CommandPolicy.BuildArguments(new("replay", RunId: "2025-01-01T00-00-00-000Z", SlowMo: 9000), options));
    Check(CommandPolicy.BuildArguments(new("replay", RunId: "2025-01-01T00-00-00-000Z", Headed: true, SlowMo: 600), options)
        .SequenceEqual(["src/replay.mjs", "--run", "2025-01-01T00-00-00-000Z", "--headed", "--slow-mo", "600"]), "Replay arguments");

    Check(CommandPolicy.BuildArguments(new("generate", OutputFolder: "team-tests"), options)
        .SequenceEqual(["src/cli.mjs", "--model", "approved-model", "--review-model", "approved-model", "--output-folder", "team-tests"]), "Output folder arguments");
    Reject(() => CommandPolicy.BuildArguments(new("generate", OutputFolder: "../outside"), options));
    Reject(() => CommandPolicy.BuildArguments(new("self-test", OutputFolder: "CON"), options));
    Reject(() => CommandPolicy.BuildArguments(new("export", RunId: "2025-01-01T00-00-00-000Z", OutputFolder: "C:\\temp"), options));
    Reject(() => CommandPolicy.BuildArguments(new("replay", RunId: "2025-01-01T00-00-00-000Z", OutputFolder: "team-tests"), options));

    const string planned = "2025-01-01T00-00-00-001Z";
    Check(CommandPolicy.BuildArguments(new("self-test", PlannedRunId: planned), options)
        .SequenceEqual(["src/cli.mjs", "--self-test", "--run-id", planned]), "Planned run arguments");
    Reject(() => CommandPolicy.BuildArguments(new("generate", Destination: root), options));
    Reject(() => CommandPolicy.BuildArguments(new("replay", RunId: planned, Destination: root), options));
    Reject(() => CommandPolicy.BuildArguments(new("self-test", Destination: root, PlannedRunId: "../test"), options));
    var engine = Directory.CreateDirectory(Path.Combine(root, "engine")).FullName;
    var allowed = Directory.CreateDirectory(Path.Combine(root, "allowed")).FullName;
    var child = Directory.CreateDirectory(Path.Combine(allowed, "my tests")).FullName;
    var outside = Directory.CreateDirectory(Path.Combine(root, "allowed-other")).FullName;
    var policy = new OutputDirectories(new EngineOptions(engine, [], [allowed]));
    var selection = policy.Validate(child, planned);
    Check(selection.Output == Path.Combine(child, planned), "Resolved output path");
    Reject(() => policy.Validate(outside, planned));
    Reject(() => policy.Validate(child + Path.DirectorySeparatorChar + "..", planned));
    Reject(() => policy.Validate("relative", planned));
    Directory.CreateDirectory(Path.Combine(child, planned));
    Reject(() => policy.Validate(child, planned));
    var protectedPolicy = new OutputDirectories(new EngineOptions(engine, [], [root]));
    Reject(() => protectedPolicy.Validate(engine, planned));

    var store = new ArtifactStore(options);
    Check((await store.ListAsync(default)).Count == 0, "Empty history");
    var id = "2025-01-01T00-00-00-000Z";
    var dir = Path.Combine(root, "artifacts", "runs", id);
    Directory.CreateDirectory(dir);
    await File.WriteAllTextAsync(Path.Combine(dir, "summary.json"),
        """{"status":"accepted","totals":{"calls":4,"elapsedMs":112000,"total":11375},"checks":{"baseline":[{"passed":true}],"mutations":[{"killed":true}]}}""");
    await File.WriteAllTextAsync(Path.Combine(dir, "delivery-1-test.json"),
        """{"status":"exported","destination":"synthetic"}""");
    var detail = await store.ReadAsync(id, default);
    Check(detail?.LatestDelivery?.GetProperty("status").GetString() == "exported", "Delivery history");
    var list = await store.ListAsync(default);
    Check(list.Count == 1 && list[0].BaselinePassed == 1 && list[0].Tokens == 11375, "Run overview");
    Check(await store.ReadSpecAsync(id, default) is null, "Missing spec");
    Directory.CreateDirectory(Path.Combine(dir, "playwright"));
    await File.WriteAllTextAsync(Path.Combine(dir, "playwright", "accepted.spec.ts"), "// test");
    Check(await store.ReadSpecAsync(id, default) == "// test", "Safe spec retrieval");
    var projectTests = Path.Combine(dir, "playwright-project", "tests");
    Directory.CreateDirectory(projectTests);
    await File.WriteAllTextAsync(Path.Combine(projectTests, "T01.spec.ts"), "// first");
    await File.WriteAllTextAsync(Path.Combine(projectTests, "T02.spec.ts"), "// second");
    await File.WriteAllTextAsync(Path.Combine(projectTests, "not-a-case.spec.ts"), "// unrelated");
    var spec = await store.ReadSpecAsync(id, default);
    Check(spec is not null && spec.Contains("// first") && spec.Contains("// second") && !spec.Contains("// unrelated"), "Organized source retrieval");
    await File.WriteAllTextAsync(Path.Combine(dir, "summary.json"),
        """{"status":"accepted","plan":{"cases":[{"id":"T01"}]}}""");
    var projectRoot = Path.Combine(dir, "playwright-project");
    var expectedFiles = new[] { "package.json", "playwright.config.ts", "README.md", "manifest.json",
        "fixtures/expert-register.html", "fixtures/expert-register.fixture.ts", "pages/expert-register.page.ts",
        "steps/expert.steps.ts", "assertions/expert.assertions.ts", "tests/T01.spec.ts", "test-data/T01.json" };
    foreach (var name in expectedFiles)
    {
        var file = Path.Combine(projectRoot, name);
        Directory.CreateDirectory(Path.GetDirectoryName(file)!);
        await File.WriteAllTextAsync(file, name);
    }
    await File.WriteAllTextAsync(Path.Combine(projectRoot, "unrelated.txt"), "not exported");
    var files = await store.ReadProjectAsync(id, default);
    Check(files is not null && files.Count == expectedFiles.Length && !files.ContainsKey("unrelated.txt") &&
        files["tests/T01.spec.ts"] == "tests/T01.spec.ts", "Browser project delivery allowlist");
    var databaseOptions = new DbContextOptionsBuilder<StudioDbContext>()
        .UseNpgsql("Host=127.0.0.1;Port=5433;Database=testing_studio;Username=testing_studio_app")
        .Options;
    using var database = new StudioDbContext(databaseOptions);
    var runEntity = database.Model.FindEntityType(typeof(RunRecord));
    Check(runEntity is not null && runEntity.GetSchema() == "studio" && runEntity.GetTableName() == "runs", "Run table mapping");
    Check(runEntity?.FindPrimaryKey()?.Properties.Single().Name == nameof(RunRecord.Id), "Stable run primary key");
    Check(runEntity?.FindProperty(nameof(RunRecord.Id))?.GetMaxLength() == 24, "Run ID length");
    Check(runEntity?.FindProperty(nameof(RunRecord.StartedAtUtc))?.GetColumnType() == "timestamp with time zone",
        "Run timestamp mapping");
    using var acceptedSummary = JsonDocument.Parse("""{"status":"accepted"}""");
    var record = RunPersistence.FromSummary(new RunDetail(planned, acceptedSummary.RootElement, false));
    Check(record.Id == planned && record.Status == "accepted" &&
        record.StartedAtUtc == new DateTimeOffset(2025, 1, 1, 0, 0, 0, 1, TimeSpan.Zero), "Accepted run metadata");
    using var failedSummary = JsonDocument.Parse("""{"status":"failed"}""");
    Check(RunPersistence.FromSummary(new RunDetail(planned, failedSummary.RootElement, false)).Status == "failed",
        "Failed run metadata");
    using var invalidSummary = JsonDocument.Parse("""{"status":"running"}""");
    try
    {
        RunPersistence.FromSummary(new RunDetail(planned, invalidSummary.RootElement, false));
        throw new Exception("Invalid summary was accepted.");
    }
    catch (JsonException) { }
    Reject(() => RunPersistence.FromSummary(new RunDetail("2025-02-31T00-00-00-001Z", acceptedSummary.RootElement, false)));
    Console.WriteLine("PASS: command-policy, filesystem and database model checks.");
}
finally { Directory.Delete(root, true); }

static void Check(bool success, string label)
{
    if (!success) throw new Exception("Failed: " + label);
}
static void Reject(Action action)
{
    try { action(); }
    catch (ArgumentException) { return; }
    throw new Exception("Unsafe request accepted.");
}
