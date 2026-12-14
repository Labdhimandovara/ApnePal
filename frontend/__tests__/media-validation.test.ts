import { describe, expect, it, vi, beforeEach } from "vitest";
import {
  formatFileSize,
  MAX_FILE_SIZE_BYTES,
  revokeMediaList,
  validateAndCreateLocalMedia,
} from "@/lib/media-validation";

describe("media-validation", () => {
  beforeEach(() => {
    vi.stubGlobal("URL", {
      createObjectURL: vi.fn((file: File) => `blob:local/${file.name}`),
      revokeObjectURL: vi.fn(),
    });
  });

  it("formats file sizes clearly", () => {
    expect(formatFileSize(500)).toBe("500 B");
    expect(formatFileSize(2048)).toBe("2 KB");
    expect(formatFileSize(2 * 1024 * 1024)).toBe("2.0 MB");
  });

  it("accepts valid image files and rejects unsupported types or oversized files", () => {
    const validPhoto = new File(["hello"], "family.jpg", { type: "image/jpeg" });
    const badType = new File(["doc"], "notes.pdf", { type: "application/pdf" });
    const oversized = new File(["big"], "huge.png", { type: "image/png" });
    Object.defineProperty(oversized, "size", { value: MAX_FILE_SIZE_BYTES + 1 });

    const result = validateAndCreateLocalMedia([validPhoto, badType, oversized], 0);

    expect(result.validItems).toHaveLength(1);
    expect(result.validItems[0].name).toBe("family.jpg");
    expect(result.validItems[0].previewUrl).toBe("blob:local/family.jpg");
    expect(result.errors).toHaveLength(2);
  });

  it("revokes blob URLs when clearing media", () => {
    const validPhoto = new File(["hello"], "cake.png", { type: "image/png" });
    const { validItems } = validateAndCreateLocalMedia([validPhoto], 0);

    revokeMediaList(validItems);
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:local/cake.png");
  });
});
