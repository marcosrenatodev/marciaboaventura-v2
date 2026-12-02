export const courtsWithOfficialPortals = [
  { code: "TJPR", name: "Tribunal de Justiça do Paraná", jurisdiction: "PR" },
  { code: "TJSC", name: "Tribunal de Justiça de Santa Catarina", jurisdiction: "SC" },
  { code: "TJRS", name: "Tribunal de Justiça do Rio Grande do Sul", jurisdiction: "RS" },
  { code: "TRF4", name: "Tribunal Regional Federal da 4ª Região", jurisdiction: "Região Sul" },
];

export const courtsForCaseRegistration = [
  ...courtsWithOfficialPortals,
  { code: "TRT9", name: "Tribunal Regional do Trabalho da 9ª Região", jurisdiction: "PR" },
  { code: "STJ", name: "Superior Tribunal de Justiça", jurisdiction: "Nacional" },
];

export function findCourtRegistration(value: string) {
  return courtsForCaseRegistration.find((court) => court.code === value || court.name === value);
}
