import { ImageResponse } from "next/og";

export const size = { width: 64, height: 64 };
export const contentType = "image/png";

export default function Icon() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "64px",
          height: "64px",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: "#0f3d32",
          color: "#f4efe4",
          fontSize: 28,
          fontWeight: 700,
        }}
      >
        Bé
      </div>
    ),
    size,
  );
}
