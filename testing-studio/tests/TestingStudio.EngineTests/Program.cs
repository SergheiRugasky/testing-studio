using TestingStudio.Application;
using TestingStudio.Infrastructure;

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

    var store = new ArtifactStore(options);
    Check((await store.ListAsync(default)).Count == 0, "Empty history");
    var id = "2025-01-01T00-00-00-000Z";
    var dir = Path.Combine(root, "artifacts", "runs", id);
    Directory.CreateDirectory(dir);
    await File.WriteAllTextAsync(Path.Combine(dir, "summary.json"),
        """{"status":"accepted","totals":{"calls":4,"elapsedMs":112000,"total":11375},"checks":{"baseline":[{"passed":true}],"mutations":[{"killed":true}]}}""");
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
    Console.WriteLine("PASS: command-policy and filesystem checks.");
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
