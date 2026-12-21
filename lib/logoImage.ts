// Логотип для iPhone: нативний Image не малює SVG (замість лого — літера), тому SVG одразу переводимо в PNG 512×512.
export async function logoPng(img: { data: Buffer; mime: string }): Promise<{ data: Buffer; mime: string }> {
  if (!/svg/i.test(img.mime) && !/^\s*(<\?xml[^>]*>\s*)?<svg/i.test(img.data.subarray(0, 200).toString())) return img;
  try {
    const sharp = (await import("sharp")).default;
    const data = await sharp(img.data, { density: 384 }).resize(512, 512, { fit: "contain", background: "#ffffff" }).flatten({ background: "#ffffff" }).png().toBuffer();
    return { data, mime: "image/png" };
  } catch { return img; }
}
