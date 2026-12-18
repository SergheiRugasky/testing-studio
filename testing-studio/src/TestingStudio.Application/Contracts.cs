using System.Text.Json;

namespace TestingStudio.Application;

public sealed record EngineOptions(
    string Root,
    IReadOnlyList<string> Models);

public sealed record CommandRequest(
    string Operation,
    string? Model = null,
    string? ReviewModel = null,
    string? Requirement = null,
    string? RunId = null,
    bool Headed = false,
    int? SlowMo = null,
    string? OutputFolder = null);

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

public sealed record RunDetail(string Id, JsonElement Summary, bool HasSpec);
public sealed record LogLine(long Sequence, DateTimeOffset Time, string Stream, string Text);
public sealed record JobSnapshot(
    string Id,
    string Operation,
    string State,
    DateTimeOffset Started,
    DateTimeOffset? Finished,
    int? ExitCode,
    long Revision,
    IReadOnlyList<LogLine> Lines);

public interface IJobUpdates
{
    Task PublishAsync(JobSnapshot snapshot);
}
