import { ImageResponse } from "next/og"
import { readFile } from "node:fs/promises"
import { join } from "node:path"

export const alt = "EditEar — Podcast edit review"
export const size = { width: 1200, height: 630 }
export const contentType = "image/png"
export default async function Image() {
  const mark = await readFile(join(process.cwd(), "public", "stripe-brand.png"))
  return new ImageResponse(
    <div
      style={{
        display: "flex",
        width: "100%",
        height: "100%",
        flexDirection: "column",
        justifyContent: "center",
        padding: 82,
        backgroundColor: "#131512",
        color: "#eae7de",
        fontFamily: "sans-serif",
      }}
    >
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: 18,
          color: "#eae7de",
          fontSize: 40,
          fontWeight: 600,
        }}
      >
        <img
          src={`data:image/png;base64,${mark.toString("base64")}`}
          width={76}
          height={76}
          alt=""
        />{" "}
        EditEar
      </div>
      <div
        style={{
          display: "flex",
          maxWidth: 1000,
          fontSize: 75,
          marginTop: 55,
          lineHeight: 1.12,
          fontWeight: 600,
        }}
      >
        Review podcast edits.
      </div>
      <div
        style={{ display: "flex", color: "#c9c9bf", fontSize: 31, lineHeight: 1.4, marginTop: 22 }}
      >
        Compare versions, listen to changes, send feedback.
      </div>
      <div
        style={{
          display: "flex",
          width: 115,
          height: 5,
          backgroundColor: "#f18b64",
          marginTop: 45,
        }}
      />
    </div>,
    size,
  )
}
