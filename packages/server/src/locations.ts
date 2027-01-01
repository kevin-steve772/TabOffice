export const locations = [
  { id: "americas", name: "美洲", city: "纽约" },
  { id: "europe", name: "欧洲", city: "伦敦" },
  { id: "asia-pacific", name: "亚太地区", city: "新加坡" },
  { id: "remote", name: "远程办公", city: "任意地点" },
] as const;

export type LocationId = (typeof locations)[number]["id"];

export function getLocation(id: string) {
  return locations.find((location) => location.id === id);
}
