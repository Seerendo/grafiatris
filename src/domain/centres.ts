/** What a centre is for other systems, by the lists of the national guide (docs/INTEROPERABILITY.md). */
export const ENTITIES = [
  ["rpis", "Red Pública Integral de Salud"],
  ["rpc", "Red Privada Complementaria"],
  ["otro-publico", "Otro público (municipio, universidad…)"],
] as const;
/** The level of each one is its first digit. It is the working list of the guide, not an official one. */
export const TYPES = [
  ["1-PS", "Puesto de salud"],
  ["1-CG", "Consultorio general"],
  ["1-CSA", "Centro de salud tipo A"],
  ["1-CSB", "Centro de salud tipo B"],
  ["1-CSC", "Centro de salud tipo C"],
  ["2-CE", "Consultorio de especialidades"],
  ["2-CES", "Centro de especialidades"],
  ["2-HD", "Hospital del día"],
  ["2-HB", "Hospital básico"],
  ["2-HG", "Hospital general"],
  ["3-CEE", "Centro especializado"],
  ["3-HE", "Hospital especializado"],
  ["3-HES", "Hospital de especialidades"],
  ["4-CEC", "Centro de experimentación clínica"],
] as const;

export type CentreDetails = {
  entity: string;
  type: string;
  phone: string;
  street: string;
  /** Of INEC: two digits are a province, four a canton and six a parish. */
  place: string;
};
export const NO_DETAILS: CentreDetails = {
  entity: "",
  type: "",
  phone: "",
  street: "",
  place: "",
};
export const centreDetails = (text: string): CentreDetails => ({
  ...NO_DETAILS,
  ...(JSON.parse(text) as Partial<CentreDetails>),
});
