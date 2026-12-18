using Microsoft.EntityFrameworkCore;

namespace TestingStudio.Infrastructure.Persistence;

public sealed class StudioDbContext(DbContextOptions<StudioDbContext> options) : DbContext(options)
{
    public DbSet<RunRecord> Runs => Set<RunRecord>();

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        modelBuilder.HasDefaultSchema("studio");

        var run = modelBuilder.Entity<RunRecord>();
        run.ToTable("runs");
        run.HasKey(x => x.Id);
        run.Property(x => x.Id).HasColumnName("id").HasMaxLength(24).ValueGeneratedNever();
        run.Property(x => x.StartedAtUtc).HasColumnName("started_at_utc").HasColumnType("timestamp with time zone");
        run.Property(x => x.Status).HasColumnName("status").HasMaxLength(16).IsRequired();
    }
}
