/**
 * What may be done, and the roles that hold it. A role is of a person in one centre: there is none
 * for all of them, and whoever runs the installation has no key of this list (docs/ACCESS.md).
 * The direction of a centre may change there what a role does, and make others.
 */
export const PERMISSION = {
  /** To be of a centre: its name, its catalogues. Nothing of a patient. */
  clinicUse: "clinic.use",
  /** Who the patients are: their identification, and not what they have. */
  clinicPatients: "clinic.patients",
  /** To give a record to whoever has none, and not to change who has one. */
  clinicEnrol: "clinic.enrol",
  clinicRegister: "clinic.register",
  clinicAppoint: "clinic.appoint",
  clinicNurse: "clinic.nurse",
  clinicPractise: "clinic.practise",
  clinicManage: "clinic.manage",
  /** Who is in emergency: to write that they came, and who waits. */
  clinicEmergency: "clinic.emergency",
  /** Within how long each level of triage is to be seen. */
  clinicTriage: "clinic.triage",
  /** To look again at the triages of others, without knowing of whom they are. */
  clinicTriageReview: "clinic.triage.review",
  /** To say whose is what another system sent: who they are, and not what it says. */
  clinicReceive: "clinic.receive",
  /** Which other systems come in. One makes it, and another lets it in. */
  clinicConnect: "clinic.connect",
  clinicSupervise: "clinic.supervise",
  /** To ask for data without identity, and to take it once somebody else approves it. */
  clinicStudy: "clinic.study",
  /** How the centre goes, in numbers: how many, and never who. */
  clinicOverview: "clinic.overview",
  /** Who works in the centre, and as what. */
  centreStaff: "centre.staff",
} as const;
export type PermissionKey = (typeof PERMISSION)[keyof typeof PERMISSION];

export const ROLES = {
  director: {
    name: "Dirección",
    about: "Dirige el centro: su equipo, sus roles y sus ajustes. No ve pacientes.",
    keys: [
      PERMISSION.clinicUse,
      PERMISSION.clinicManage,
      PERMISSION.clinicTriage,
      PERMISSION.centreStaff,
      PERMISSION.clinicConnect,
      PERMISSION.clinicOverview,
    ],
  },
  registration: {
    name: "Admisión",
    about: "Recibe a los pacientes: sus datos y sus citas.",
    keys: [
      PERMISSION.clinicUse,
      PERMISSION.clinicPatients,
      PERMISSION.clinicEnrol,
      PERMISSION.clinicRegister,
      PERMISSION.clinicAppoint,
      PERMISSION.clinicReceive,
      PERMISSION.clinicEmergency,
    ],
  },
  nursing: {
    name: "Enfermería",
    about: "Mide, administra y hace el triaje.",
    // Whoever comes without an appointment may have no record yet.
    keys: [
      PERMISSION.clinicUse,
      PERMISSION.clinicPatients,
      PERMISSION.clinicEnrol,
      PERMISSION.clinicNurse,
      PERMISSION.clinicEmergency,
      PERMISSION.clinicTriageReview,
    ],
  },
  medicine: {
    name: "Medicina",
    about: "Atiende, receta y ve la historia clínica.",
    keys: [
      PERMISSION.clinicUse,
      PERMISSION.clinicPatients,
      PERMISSION.clinicEnrol,
      PERMISSION.clinicPractise,
      PERMISSION.clinicEmergency,
      PERMISSION.clinicTriageReview,
    ],
  },
  privacy: {
    name: "Protección de datos",
    about: "Revisa quién vio a cada paciente y aprueba lo que sale del centro.",
    keys: [
      PERMISSION.clinicUse,
      PERMISSION.clinicPatients,
      PERMISSION.clinicSupervise,
      PERMISSION.clinicConnect,
    ],
  },
  // They see no patient: what they are given says of nobody who it is.
  research: {
    name: "Investigación",
    about: "Pide datos sin identidad. No ve pacientes.",
    keys: [PERMISSION.clinicUse, PERMISSION.clinicStudy],
  },
} as const satisfies Record<
  string,
  { name: string; about: string; keys: readonly PermissionKey[] }
>;

export type RoleId = keyof typeof ROLES;
export const ROLE_IDS = Object.keys(ROLES) as [RoleId, ...RoleId[]];
export const isRole = (id: string): id is RoleId => Object.hasOwn(ROLES, id);

/** One thing that may be given to a role or not, as it is told to whoever gives it. */
export type Ability = {
  key: PermissionKey;
  name: string;
  about: string;
  /** Without these it would open nothing. */
  needs?: readonly PermissionKey[];
  /** The part of the installation it is of, which may be off. */
  part?: string;
};
const PATIENTS = [PERMISSION.clinicPatients];
/** All of them, by module and in the order of the menu. */
export const MODULES: readonly { id: string; name: string; abilities: readonly Ability[] }[] = [
  {
    id: "patients",
    name: "Pacientes",
    abilities: [
      {
        key: PERMISSION.clinicPatients,
        name: "Ver quiénes son",
        about: "Su identificación y cómo encontrarlos, no lo que tienen.",
      },
      {
        key: PERMISSION.clinicEnrol,
        name: "Registrar a quien no tiene ficha",
        about: "Crea pacientes nuevos, sin cambiar a los que ya están.",
        needs: PATIENTS,
        part: "admission",
      },
      {
        key: PERMISSION.clinicRegister,
        name: "Cambiar sus datos y unir duplicados",
        about: "Corrige la ficha de cualquier paciente.",
        needs: [PERMISSION.clinicPatients, PERMISSION.clinicEnrol],
        part: "admission",
      },
    ],
  },
  {
    id: "appointments",
    name: "Citas",
    abilities: [
      {
        key: PERMISSION.clinicAppoint,
        name: "Dar y cambiar citas",
        about: "Ve la agenda del centro con el motivo de cada cita.",
        needs: PATIENTS,
        part: "appointments",
      },
    ],
  },
  {
    id: "nursing",
    name: "Enfermería",
    abilities: [
      {
        key: PERMISSION.clinicNurse,
        name: "Atender en enfermería",
        about: "Signos vitales, lo que se administra y los antecedentes del paciente.",
        needs: PATIENTS,
        part: "nursing",
      },
    ],
  },
  {
    id: "care",
    name: "Atención médica",
    abilities: [
      {
        key: PERMISSION.clinicPractise,
        name: "Atender y recetar",
        about: "Abre toda la historia clínica, con un motivo para verla.",
        needs: PATIENTS,
        part: "care",
      },
    ],
  },
  {
    id: "emergency",
    name: "Emergencia",
    abilities: [
      {
        key: PERMISSION.clinicEmergency,
        name: "Registrar llegadas y ver quién espera",
        about: "El triaje lo hace quien además atiende en enfermería o en medicina.",
        needs: PATIENTS,
        part: "emergency",
      },
      {
        key: PERMISSION.clinicTriageReview,
        name: "Revisar triajes de otras personas",
        about: "Sin saber de quién son ni quién los hizo.",
        part: "emergency",
      },
      {
        key: PERMISSION.clinicTriage,
        name: "Cambiar sus ajustes",
        about: "Tiempos, áreas, condiciones de cada nivel y pantalla de la sala.",
        part: "emergency",
      },
    ],
  },
  {
    id: "exchange",
    name: "Otros sistemas",
    abilities: [
      {
        key: PERMISSION.clinicReceive,
        name: "Decir de quién es lo recibido",
        about: "Une lo que envió otro sistema con su paciente, sin ver lo que dice.",
        needs: PATIENTS,
        part: "exchange",
      },
      {
        key: PERMISSION.clinicConnect,
        name: "Ver y cerrar conexiones",
        about: "Crearlas pide también Catálogos, y aprobarlas, Protección de datos.",
        part: "exchange",
      },
    ],
  },
  {
    id: "privacy",
    name: "Protección de datos",
    abilities: [
      {
        key: PERMISSION.clinicSupervise,
        name: "Revisar accesos y aprobar",
        about: "Quién vio a cada paciente y por qué; aprueba estudios, uniones y conexiones.",
        needs: PATIENTS,
      },
    ],
  },
  {
    id: "overview",
    name: "Panel general",
    abilities: [
      {
        key: PERMISSION.clinicOverview,
        name: "Ver cómo va el centro",
        about: "Cuántas citas, atenciones, pacientes nuevos y llegadas, sin decir de quién.",
      },
    ],
  },
  {
    id: "studies",
    name: "Estudios",
    abilities: [
      {
        key: PERMISSION.clinicStudy,
        name: "Pedir datos sin identidad",
        about: "Los recibe cuando Protección de datos lo aprueba.",
      },
    ],
  },
  {
    id: "catalogs",
    name: "Catálogos",
    abilities: [
      {
        key: PERMISSION.clinicManage,
        name: "Cambiar los catálogos del centro",
        about: "Servicios, profesionales, horarios y códigos.",
      },
    ],
  },
  {
    id: "staff",
    name: "Equipo y roles",
    abilities: [
      {
        key: PERMISSION.centreStaff,
        name: "Decir quién trabaja aquí y qué hace",
        about: "Solo lo tiene Dirección.",
      },
    ],
  },
];
const ABILITIES = MODULES.flatMap(({ abilities }) => abilities);
/** Who works in a centre, and as what, is only said by its direction. */
export const givable = (key: string): boolean =>
  key !== PERMISSION.centreStaff && ABILITIES.some((one) => one.key === key);

/** Those keys with what they need, in the order of the modules, and nothing that is not given. */
export function roleKeys(keys: readonly string[]): PermissionKey[] {
  const held = new Set<string>();
  const add = (key: string) => {
    if (held.has(key) || !givable(key)) return;
    held.add(key);
    ABILITIES.find((one) => one.key === key)!.needs?.forEach(add);
  };
  keys.forEach(add);
  return [PERMISSION.clinicUse, ...ABILITIES.map(({ key }) => key).filter((key) => held.has(key))];
}

/** The names of the modules that something in them opens. */
export const modulesOf = (keys: readonly string[]): string[] =>
  MODULES.filter(({ abilities }) => abilities.some(({ key }) => keys.includes(key))).map(
    ({ name }) => name,
  );

/** What a role is in a centre. */
export type Role = {
  id: string;
  name: string;
  about: string;
  keys: readonly PermissionKey[];
  /** Made in the centre: its name is as somebody wrote it. */
  made: boolean;
  /** Came with the system, and the centre changed what it does. */
  changed: boolean;
  /** How many times it was written: 0 for one as it came. */
  version: number;
};
export type RoleRow = {
  id: string;
  name: string | null;
  about: string;
  keys: string;
  version: number;
};
/** The roles of a centre: those of the system as it has them, and then its own. */
export function rolesWith(rows: readonly RoleRow[]): Role[] {
  const own = rows.filter((row) => row.name !== null && !isRole(row.id));
  return [
    ...ROLE_IDS.map((id): Role => {
      const row = id === "director" ? undefined : rows.find((one) => one.id === id);
      const { name, about, keys } = ROLES[id];
      return {
        id,
        name,
        about,
        keys: row ? roleKeys(row.keys.split(",")) : keys,
        made: false,
        changed: Boolean(row),
        version: row?.version ?? 0,
      };
    }),
    ...own
      .sort((a, b) => a.name!.localeCompare(b.name!, "es"))
      .map((row) => ({
        id: row.id,
        name: row.name!,
        about: row.about,
        keys: roleKeys(row.keys.split(",")),
        made: true,
        changed: false,
        version: row.version,
      })),
  ];
}
