"use client";
export default function PrintButton() {
  return <button className="small" onClick={() => window.print()}>Друк / зберегти PDF</button>;
}
