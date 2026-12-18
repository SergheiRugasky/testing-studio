using Microsoft.AspNetCore.SignalR;
using TestingStudio.Application;

namespace TestingStudio.Api;

public sealed class StudioHub : Hub { }

public sealed class HubJobUpdates(IHubContext<StudioHub> hub) : IJobUpdates
{
    public Task PublishAsync(JobSnapshot snapshot) =>
        hub.Clients.All.SendAsync("JobUpdated", snapshot);
}
