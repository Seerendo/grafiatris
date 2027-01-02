/** The roles of a centre: what each one may do, by module. */
export const enRoles: Record<string, string> = {
  Rol: "Role",
  Editar: "Edit",
  Borrar: "Delete",
  Módulos: "Modules",
  Origen: "Origin",
  "Creado aquí": "Made here",
  Modificado: "Changed",
  "Viene con el sistema": "Comes with the system",
  "Qué puede hacer cada rol en este centro. Una persona puede tener varios.":
    "What each role may do in this centre. Somebody may have several.",
  "Nuevo rol": "New role",
  "¿Borrar el rol {0}?": "Delete the role {0}?",
  "¿Restablecer el rol {0}?": "Put the role {0} back?",
  "Nadie lo tiene. No se puede recuperar.": "Nobody has it. It cannot be recovered.",
  "Vuelve a tener las funciones con que vino, también para quienes lo tienen.":
    "It goes back to what it came with, also for those who have it.",
  "Elige al menos una función.": "Choose at least one thing it may do.",
  "Este rol es igual en todos los centros y no se cambia.":
    "This role is the same in every centre and is not changed.",
  "Tienes este rol: solo lo puede cambiar otra persona de Dirección.":
    "You have this role: only somebody else of the direction may change it.",
  "Lo tienen: {0}. El cambio vale en cuanto guardes.":
    "Held by: {0}. The change applies as soon as you save.",
  "Empieza con las funciones de {0}.": "It begins with what {0} does.",
  "Datos del rol": "About the role",
  "Nombre del rol": "Name of the role",
  "Escribe el nombre del rol.": "Write the name of the role.",
  "Para qué es": "What it is for",
  "Se ve al dar el rol a una persona.": "It is shown when the role is given to somebody.",
  "Lo necesita: {0}.": "Needed by: {0}.",
  "Esta parte está desactivada en la instalación.": "This part is off in the installation.",
  "Qué podrá hacer": "What they will be able to do",
  "Sin roles no está en el equipo del centro.":
    "Without roles they are not in the team of the centre.",
  "Ese rol ya no está.": "That role is no longer there.",
  "El rol de Dirección no se cambia.": "The role of the direction is not changed.",
  "Tienes ese rol: lo cambia otra persona de Dirección.":
    "You have that role: somebody else of the direction changes it.",
  "Otra persona cambió este rol. Ábrelo de nuevo.":
    "Somebody else changed this role. Open it again.",
  "El centro ya tiene demasiados roles.": "The centre has too many roles already.",
  "Ya hay un rol con ese nombre.": "There is already a role with that name.",
  "Hay personas con ese rol: quítaselo primero.":
    "There are people with that role: take it from them first.",
  "Dirige el centro: su equipo, sus roles y sus ajustes. No ve pacientes.":
    "Directs the centre: its team, its roles and its settings. Sees no patients.",
  "Recibe a los pacientes: sus datos y sus citas.":
    "Receives the patients: their data and their appointments.",
  "Mide, administra y hace el triaje.": "Measures, gives medicines and triages.",
  "Atiende, receta y ve la historia clínica.": "Attends, prescribes and sees the clinical record.",
  "Revisa quién vio a cada paciente y aprueba lo que sale del centro.":
    "Reviews who saw each patient and approves what leaves the centre.",
  "Pide datos sin identidad. No ve pacientes.": "Asks for data without identity. Sees no patients.",
  "Ver quiénes son": "See who they are",
  "Su identificación y cómo encontrarlos, no lo que tienen.":
    "Their identification and how to find them, not what they have.",
  "Registrar a quien no tiene ficha": "Register whoever has no record",
  "Crea pacientes nuevos, sin cambiar a los que ya están.":
    "Makes new patients, without changing those who are there.",
  "Cambiar sus datos y unir duplicados": "Change their data and join duplicates",
  "Corrige la ficha de cualquier paciente.": "Corrects the record of any patient.",
  "Dar y cambiar citas": "Give and change appointments",
  "Ve la agenda del centro con el motivo de cada cita.":
    "Sees the diary of the centre with the reason of each appointment.",
  "Atender en enfermería": "Attend in nursing",
  "Signos vitales, lo que se administra y los antecedentes del paciente.":
    "Vital signs, what is given and the background of the patient.",
  "Atender y recetar": "Attend and prescribe",
  "Abre toda la historia clínica, con un motivo para verla.":
    "Opens all of the clinical record, with a reason to see it.",
  "Registrar llegadas y ver quién espera": "Write arrivals and see who waits",
  "El triaje lo hace quien además atiende en enfermería o en medicina.":
    "Triage is done by whoever also attends in nursing or medicine.",
  "Revisar triajes de otras personas": "Review the triages of others",
  "Sin saber de quién son ni quién los hizo.": "Without knowing whose they are or who made them.",
  "Cambiar sus ajustes": "Change its settings",
  "Tiempos, áreas, condiciones de cada nivel y pantalla de la sala.":
    "Times, areas, conditions of each level and the screen of the room.",
  "Decir de quién es lo recibido": "Say whose is what was received",
  "Une lo que envió otro sistema con su paciente, sin ver lo que dice.":
    "Joins what another system sent with its patient, without seeing what it says.",
  "Ver y cerrar conexiones": "See and close connections",
  "Crearlas pide también Catálogos, y aprobarlas, Protección de datos.":
    "Making them also asks for Catalogues, and approving them, for Data protection.",
  "Revisar accesos y aprobar": "Review accesses and approve",
  "Quién vio a cada paciente y por qué; aprueba estudios, uniones y conexiones.":
    "Who saw each patient and why; approves studies, joined records and connections.",
  "Pedir datos sin identidad": "Ask for data without identity",
  "Los recibe cuando Protección de datos lo aprueba.":
    "They receive them once Data protection approves it.",
  "Cambiar los catálogos del centro": "Change the catalogues of the centre",
  "Servicios, profesionales, horarios y códigos.": "Services, professionals, timetables and codes.",
  "Equipo y roles": "Team and roles",
  "Decir quién trabaja aquí y qué hace": "Say who works here and as what",
  "Solo lo tiene Dirección.": "Only the direction has it.",
  "{0} (hasta {1})": "{0} (until {1})",
  "{0} (terminó: {1})": "{0} (ended: {1})",
  "Terminó: {0}": "Ended: {0}",
  "Fecha de fin": "End date",
  "Fecha de fin de {0}": "End date of {0}",
  "Hora de fin": "End time",
  "Vacía: hasta que se lo quites.": "Empty: until you take it away.",
  "Escribe una fecha válida.": "Write a valid date.",
  "La fecha de fin ya pasó.": "The end date has passed.",
  "El rol de Dirección no lleva fecha de fin.": "The direction role has no end date.",
  "Puedes dar varios: se suman. Con fecha de fin, el rol se quita solo. Qué hace cada uno se cambia en Roles.":
    "You can give several: they add up. With an end date, the role goes away by itself. What each one does is changed in Roles.",
};
