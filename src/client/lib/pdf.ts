import type { TVirtualFileSystem } from "pdfmake/interfaces";

/** Dùng chung cho các file PDF tạo trên trình duyệt (phiếu xuất kho, bảng giá). */

/** pdfmake chỉ đọc PNG/JPEG: logo WebP (hoặc khác) được vẽ lại thành PNG. */
export async function logoForPdf(logo: string | null): Promise<string | null> {
  if (!logo) return null;
  if (/^data:image\/(png|jpe?g);base64,/.test(logo)) return logo;
  try {
    const image = new Image();
    image.src = logo;
    await image.decode();
    const canvas = document.createElement("canvas");
    canvas.width = image.naturalWidth;
    canvas.height = image.naturalHeight;
    canvas.getContext("2d")?.drawImage(image, 0, 0);
    return canvas.toDataURL("image/png");
  } catch {
    return null; // logo hỏng thì bỏ qua, phiếu vẫn xuất được
  }
}

export async function loadPdfMake() {
  // Tải động: ~1,7 MB thư viện + font chỉ được tải khi người dùng bấm in phiếu.
  const [pdfMakeModule, vfsModule] = await Promise.all([
    import("pdfmake/build/pdfmake"),
    import("pdfmake/build/vfs_fonts"),
  ]);
  const pdfMake = (pdfMakeModule as unknown as { default?: typeof pdfMakeModule }).default ?? pdfMakeModule;
  // vfs_fonts là module CommonJS (`module.exports = vfs`); tuỳ bundler nó nằm ở `.default` hoặc chính module.
  const vfs = ((vfsModule as { default?: TVirtualFileSystem }).default ?? vfsModule) as TVirtualFileSystem;
  pdfMake.addVirtualFileSystem(vfs);
  return pdfMake;
}
