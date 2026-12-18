using System.Text.RegularExpressions;
using TestingStudio.Application;

namespace TestingStudio.Infrastructure;

public sealed partial class OutputDirectories(EngineOptions options)
{
    public IReadOnlyList<string> Roots { get; } = (options.OutputRoots ?? [Path.GetDirectoryName(options.Root)!])
        .Select(Path.GetFullPath).Distinct(OperatingSystem.IsWindows() ? StringComparer.OrdinalIgnoreCase : StringComparer.Ordinal).ToArray();

    [GeneratedRegex(@"^(con|prn|aux|nul|com[0-9¹²³]|lpt[0-9¹²³])(\.|$)", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant)]
    private static partial Regex Reserved();

    public (string Directory, string Root, string Output) Validate(string destination, string runId)
    {
        if (!CommandPolicy.IsRunId(runId)) throw new ArgumentException("Invalid run ID.");
        var directory = NormalizeLocalPath(destination);
        var root = Roots.FirstOrDefault(candidate => Contains(candidate, directory))
            ?? throw new ArgumentException("Choose a directory inside an approved output root.");
        CheckRealDirectory(root);
        CheckRealDirectory(directory);
        if (Contains(options.Root, directory) && !Contains(Path.Combine(options.Root, "artifacts", "exports"), directory))
            throw new ArgumentException("Engine source and canonical run artifacts are protected.");
        var output = Path.Combine(directory, runId);
        try
        {
            _ = File.GetAttributes(output);
            throw new ArgumentException("Run destination already exists. Choose another directory.");
        }
        catch (FileNotFoundException) { }
        catch (DirectoryNotFoundException) { }
        return (directory, root, output);
    }

    private static bool Contains(string root, string target)
    {
        var relative = Path.GetRelativePath(root, target);
        return relative == "." || (!Path.IsPathRooted(relative) && relative != ".." &&
            !relative.StartsWith(".." + Path.DirectorySeparatorChar, StringComparison.Ordinal));
    }

    private static string NormalizeLocalPath(string value)
    {
        if (string.IsNullOrWhiteSpace(value) || value.Length > 2048 || !Path.IsPathFullyQualified(value))
            throw new ArgumentException("Choose an existing absolute local directory.");
        if (OperatingSystem.IsWindows() && (value.Length < 3 || !char.IsAsciiLetter(value[0]) || value[1] != ':' ||
            (value[2] != '\\' && value[2] != '/')))
            throw new ArgumentException("Network and device paths are not supported.");
        var root = Path.GetPathRoot(value)!;
        if (OperatingSystem.IsWindows() && new DriveInfo(root).DriveType == DriveType.Network)
            throw new ArgumentException("Network drives are not supported.");
        foreach (var segment in value[root.Length..].Split([Path.DirectorySeparatorChar, Path.AltDirectorySeparatorChar],
            StringSplitOptions.RemoveEmptyEntries))
        {
            if (segment is "." or ".." || segment.Equals(".git", StringComparison.OrdinalIgnoreCase) ||
                segment.Equals("node_modules", StringComparison.OrdinalIgnoreCase) ||
                segment.Equals(".opencode", StringComparison.OrdinalIgnoreCase) || segment.Equals(".auth", StringComparison.OrdinalIgnoreCase) ||
                segment.IndexOfAny(Path.GetInvalidFileNameChars()) >= 0 ||
                (OperatingSystem.IsWindows() && (Reserved().IsMatch(segment) || segment.EndsWith('.') || segment.EndsWith(' '))))
                throw new ArgumentException("Invalid or protected directory segment.");
        }
        return Path.TrimEndingDirectorySeparator(Path.GetFullPath(value));
    }

    private static void CheckRealDirectory(string value)
    {
        var normalized = NormalizeLocalPath(value);
        var root = Path.GetPathRoot(normalized)!;
        var current = root;
        foreach (var segment in normalized[root.Length..].Split(Path.DirectorySeparatorChar, StringSplitOptions.RemoveEmptyEntries))
        {
            current = Path.Combine(current, segment);
            var attributes = File.GetAttributes(current);
            if ((attributes & FileAttributes.Directory) == 0 || (attributes & FileAttributes.ReparsePoint) != 0)
                throw new ArgumentException("Directory links, junctions and non-directories are not supported.");
        }
        if (!Directory.Exists(current)) throw new ArgumentException("Directory does not exist.");
    }

}
