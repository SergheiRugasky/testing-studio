using System.Text.Json;

namespace TestingStudio.Application;

public sealed record EngineOptions(
    string Root,
    IReadOnlyList<string> Models,
    IReadOnlyList<string>? OutputRoots = null);

public sealed record CommandRequest(
    string Operation,
    string? Model = null,
    string? ReviewModel = null,
    string? Requirement = null,
    string? RunId = null,
    bool Headed = false,
    int? SlowMo = null,
    string? OutputFolder = null,
    string? Destination = null,
    string? PlannedRunId = null);

public sealed record RunOverview(
    string Id,
    string Status,
    string Mode,
    string? Model,
    int ModelCalls,
    double ModelSeconds,
    long Tokens,
    int BaselinePassed,
    int BaselineTotal,
    int MutationsDetected,
    int MutationsTotal,
    bool HasSpec);

public sealed record RunDetail(string Id, JsonElement Summary, bool HasSpec, JsonElement? LatestDelivery = null);
public sealed record LogLine(long Sequence, DateTimeOffset Time, string Stream, string Text);
public sealed record JobSnapshot(
    string Id,
    string Operation,
    string State,
    DateTimeOffset Started,
    DateTimeOffset? Finished,
    int? ExitCode,
    long Revision,
    IReadOnlyList<LogLine> Lines,
    string? Destination = null,
    string? OutputPath = null);

public interface IJobUpdates
{
    Task PublishAsync(JobSnapshot snapshot);
}
