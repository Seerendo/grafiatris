/**
 * What may be done, and the roles that hold it. A role is of a person in one centre: there is none
 * for all of them, and whoever runs the installation has no key of this list (docs/ACCESS.md).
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
  /** Who works in the centre, and as what. */
  centreStaff: "centre.staff",
} as const;
export type PermissionKey = (typeof PERMISSION)[keyof typeof PERMISSION];

export const ROLES = {
  director: {
    name: "Dirección",
    keys: [
      PERMISSION.clinicUse,
      PERMISSION.clinicManage,
      PERMISSION.clinicTriage,
      PERMISSION.centreStaff,
      PERMISSION.clinicConnect,
    ],
  },
  registration: {
    name: "Admisión",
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
    keys: [PERMISSION.clinicUse, PERMISSION.clinicStudy],
  },
} as const satisfies Record<string, { name: string; keys: readonly PermissionKey[] }>;

export type RoleId = keyof typeof ROLES;
export const ROLE_IDS = Object.keys(ROLES) as [RoleId, ...RoleId[]];
export const isRole = (id: string): id is RoleId => Object.hasOwn(ROLES, id);

/** What those roles hold together, in one centre. */
export const keysOf = (roles: readonly string[]): PermissionKey[] => [
  ...new Set(roles.filter(isRole).flatMap((id): readonly PermissionKey[] => ROLES[id].keys)),
];
