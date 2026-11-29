export function formatTime(s: string): string {
  const d = new Date(s);
  if (Number.isNaN(d.getTime())) {
    return "";
  }
  const two = (n: number) => String(n).padStart(2, "0");
  return `${String(d.getFullYear())}-${two(d.getMonth() + 1)}-${two(d.getDate())} ${two(d.getHours())}:${two(d.getMinutes())}`;
}
