namespace BarcodeScannerServer.Models;

public class ScannerOptions
{
    public int    Fps            { get; set; } = 15;
    public bool   BeepOnScan    { get; set; } = true;
    public string HighlightColor { get; set; } = "#00FF88";
    public bool   ShowOverlay   { get; set; } = true;
    public bool   ContinuousScan { get; set; } = true;
    public int    DeduplicateMs { get; set; } = 1500;
    public List<string>? Formats { get; set; }
}
