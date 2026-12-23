/** Which place shows a toast: the last one that opened. 0 = the root view, which a sheet or the full-screen workout covers. */
export const addHost = (hosts: number[], id: number) => [
  ...hosts.filter((h) => h !== id),
  id,
];
export const dropHost = (hosts: number[], id: number) =>
  hosts.filter((h) => h !== id);
export const topHost = (hosts: number[]) => hosts.at(-1) ?? 0;
