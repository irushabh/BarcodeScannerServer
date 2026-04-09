namespace BarcodeScannerServer.Models;

public class BarcodeResult
{
    public string Text      { get; set; } = string.Empty;
    public string Format    { get; set; } = string.Empty;
    public DateTime Timestamp { get; set; } = DateTime.UtcNow;
}
