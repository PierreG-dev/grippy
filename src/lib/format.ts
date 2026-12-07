// Formats d'affichage de l'interface (français).

const nf1 = new Intl.NumberFormat("fr-FR", { minimumFractionDigits: 1, maximumFractionDigits: 1 });

export function formatSize(bytes: number): string {
  const ko = bytes / 1024;
  if (ko < 1024) return `${nf1.format(ko)} Ko`;
  const mo = ko / 1024;
  if (mo < 1024) return `${nf1.format(mo)} Mo`;
  return `${nf1.format(mo / 1024)} Go`;
}

const dateFmt = new Intl.DateTimeFormat("fr-FR", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "Europe/Paris" });
const dateTimeFmt = new Intl.DateTimeFormat("fr-FR", {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "Europe/Paris",
});

export const formatDate = (unixSeconds: number) => dateFmt.format(new Date(unixSeconds * 1000));
export const formatDateTime = (unixSeconds: number) => dateTimeFmt.format(new Date(unixSeconds * 1000)).replace(",", "");
export const formatIsoDate = (iso: string) => dateFmt.format(new Date(iso));
