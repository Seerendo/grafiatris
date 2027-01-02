# Design

What there is, why it is so, and what is missing. Who may see what is in [ACCESS.md](ACCESS.md), how the data is protected in
[DATA-PROTECTION.md](DATA-PROTECTION.md), and how it is exchanged with other systems in [INTEROPERABILITY.md](INTEROPERABILITY.md).

## Rules

- **Nothing of a patient is deleted.** What is no longer so is ended or corrected, and what it said stays. The database refuses the rest.
- **Every write is one transaction**, and says which version it saw: two people on the same thing do not overwrite each other.
- **Sealed by patient.** What is written of somebody is sealed with a key of theirs, itself sealed with that of the installation. Names and
  documents are found by a keyed digest of each word, so the search is by whole words or their beginning. Those digests tell which patients
  share a name to whoever has the database, though not which name.
- **What is off costs nothing.** Admission, appointments, nursing, care, emergency and other systems are turned on one by one.
- **It suggests nothing.** No diagnosis, dose nor warning: it shows what was written, and the professional decides.

## What there is

| Part         | Where                                         | Does                                                                                                                                                                 |
| ------------ | --------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Persons      | `clinic_patient`, `server/clinic/patients.ts` | Everybody known is one row. A patient is a person with a number, so nobody is written twice                                                                          |
| Family       | `clinic_kin`, `server/graph/`                 | Father, mother and spouse are persons too. Only ids go to Grafeno, for a family tree that has no screen yet                                                          |
| Patients     | `domain/clinic-fields.ts`                     | Registered once in each institution. The same document is the same patient; one who looks alike is asked about; somebody unidentified is registered, and named later |
| Identifiers  | `domain/clinic-papers.ts`                     | What other systems know a patient, a professional and a centre by, and when it is right                                                                              |
| Catalogues   | `server/clinic/catalog.ts`                    | Each centre has its services, professionals and rooms; each institution the rest. What they begin with is that of Ecuador                                            |
| Appointments | `server/clinic/appointments.ts`               | Free times of each professional. Two at the same time are not given, and others are offered                                                                          |
| Nursing      | `server/clinic/nursing.ts`                    | Between the appointment and being seen, or skipped, as each service says. What is measured goes with the age                                                         |
| Background   | `server/clinic/background.ts`                 | Allergies, blood type, health problems: of the patient, and not of one attention                                                                                     |
| Medical care | `server/clinic/care.ts`                       | Drafts, diagnoses, prescriptions and orders on paper, and the clinical record. Once it ends, only who did it corrects it                                             |
| Emergency    | `server/clinic/emergency.ts`                  | [Who came, how urgent they are and how they left](EMERGENCY.md#what-there-is), known or not. A person chooses the level                                              |
| Studies      | `server/clinic/studies.ts`                    | [Data without identity](STUDIES.md), asked for by one person and approved by another                                                                                 |
| Duplicates   | `server/clinic/pairs.ts`                      | [Two records of one person](INTEROPERABILITY.md#patients-that-are-there-twice), joined by two people, and separated if it was wrong                                  |
| Others       | `server/clinic/gate.ts`, `foreign.ts`         | [Other systems](INTEROPERABILITY.md#the-door) that ask for a record or send one, which is kept apart                                                                 |
| Lists        | `server/clinic/codes.ts`                      | ICD-10 and LOINC, loaded from their official file by a direction. **They are not in this repository**: their texts have owners                                       |

A patient's page is only of who they are. What each part knows of them is in that part.

### The menu

One tree, in four branches. Each person sees only the lines their roles open, and a branch only while it has one of them
([sections.ts](../src/components/clinic/sections.ts)).

| Branch             | Has                                                                                                                                                                      |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Salud**          | What is done with patients: Pacientes, Personas, Citas, Enfermería, Atención médica, Emergencia, Motivos de acceso, Duplicados, Recibidos                                |
| **Estadísticas**   | What is counted, without saying who anybody is: Panel general, Calidad de emergencia, Estudios. **A new figure, report or dashboard goes here**, and not in its own part |
| **Administración** | Who works and what they did: Equipo, Roles, Actividad, Conexiones; and for whoever runs the installation, Cuentas, Centros, Partes, Actividad                            |
| **Configuración**  | How the centre works: Catálogos, Ajustes de emergencia                                                                                                                   |

### Choosing one of many

A form never unfolds a list of what may be chosen: with hundreds of patients it would push down all that is under it. It has one line, and
what is looked for opens in a window over it ([FindWindow.tsx](../src/components/modules/FindWindow.tsx)), as in Tryton:

- **Patients and persons** ([Finder.tsx](../src/components/clinic/Finder.tsx)): in appointments, nursing, medical care, emergency, what other
  systems sent, and the family. By name, document or number, 50 at a time and with pages. Whoever is not there is registered from it.
- **Any other list** is a field that is written in, whose few lines float under it. With more than ten, its last line or **F2** opens the window.
- A click looks at one; a double click, Enter or **Elegir** takes it. Escape closes the window and leaves the form as it was.

**A new module uses these two**, `PatientField` and `Pick`, and no list of its own. `clinic-many.e2e.mjs` tries it with 400 patients. Since
the patients are only read when the window opens, a form that does not need them no longer writes that they were seen.

### What does not fit

- A strip wider than its place, such as the sections of a page, has a button on each side and no bar of the browser
  ([SideStrip.tsx](../src/components/modules/SideStrip.tsx)). The chosen one is brought into sight, also when the page chooses it to show what
  is missing.
- The names of the menu are never cut: one that does not fit takes another line.
- Under 480 px of height (`low:`), as with the page enlarged two or three times, a list scrolls with all that is on top of it, and what is done
  with the chosen one is in one line that stays below.
- Where the keyboard is is always drawn. In the fields the line is inside, so nothing moves and the edge of what is wrong is still seen; with the
  mouse there is only the caret.

### What a list holds

- What is done is done with a row in sight. When the search, the filter, the order or the page
  changes, what was chosen is let go at once, and it does not come back by itself. The rows of
  before stay, greyed, until the new ones come, and nothing can be done with them. If they cannot be
  read, there are no rows and no actions, only the way to ask again.
- An answer to something that is no longer asked is thrown away. Reading the same again keeps what
  was chosen, while it is still there.
- With the keyboard, Tab stops once in the rows, in the one that is chosen, and the arrows go through
  them. So on the way to the actions nothing else is chosen.
- A list without rows has no strip of actions. It says what is missing, in the words of that list and
  of its filter, and what will be there. It offers nothing that whoever reads it may not do.
- What reaches every centre says so, and asks before it takes something away.

### How a centre goes

**Estadísticas → Panel general** ([overview.ts](../src/server/clinic/overview.ts)) is the first thing the direction sees. It counts, in one
centre and by period, and says what there was in the same part of the period before:

- **Appointments** by the day they are for, all of them; what became of them; and by service. Who did not come is said of those known to have
  come or not, without the cancelled ones nor those nobody closed, which have their own line.
- **Medical attentions** that ended, by the day they began, and how many people they were of. Drafts are not counted.
- **New patients** by where and when they were registered, though they are of all the institution. Two records joined are one.
- **Arrivals at emergency**, without the mistaken ones, and the attentions of nursing.

It opens nothing that is sealed, and no name, number nor professional goes out of the server. Small numbers are shown as they are: it is for
whoever answers for the centre, and not to be published. What is of a part that is off is not there. Today is counted until now and compared
with all of yesterday. The direction has it, and may give it to another role: **Ver cómo va el centro**.

## What must be right in each part

- **Patients.** Before creating one, it searches: same document, or similar name and date of birth. Whoever arrives without identification is admitted at once as unknown, and is
  identified later. A newborn is linked to their mother.
- **Triage.** Five levels, with the times of each centre. It orders the list; it does not decide. What Ecuador and Manchester ask, with its sources, is in
  [EMERGENCY.md](EMERGENCY.md).
- **Appointments.** Two people cannot take the same slot: one after another for each agenda, as the stock does. Overbooking is a permission, and is seen.
- **Prescriptions.** Medicine, dose, unit, route, how often, how long: each its own field. The allergies are in sight while prescribing. A prescription is not changed: it is
  stopped, and another one is made.
- **Giving medication.** Right patient, medicine, dose, route, time: the screen shows the five together, with a bar code later. Not given is also written, and why.
- **Beds.** Free, taken, to be cleaned, out of use. A transfer frees one and takes the other in the same transaction.
- **Pharmacy.** Batch and expiry, the one that expires first goes out first, none expired. There is no stock here yet.
  Controlled medicines need a second person.
- **Laboratory.** Asked for, sample taken, received, result, **validated**. Before that, only the laboratory sees it. A critical value asks who was told, and when. A corrected result keeps the one before.
- **Imaging.** The report is here. The pictures are in a DICOM server, [Orthanc](https://orthanc.uclouvain.be/book/faq/licensing.html), one more optional container, asked only
  through Grafiatris, which checks who may see them. Without it, the report and attached files.
- **Cash desk.** The price is that of the day it was done. Nothing is erased: it is reversed. The invoice depends on the country. What is owed never stops care: no screen of care asks for it.

### What it does not do on purpose

**It suggests no diagnosis nor dose, and warns of no interaction.** Software that does it for a patient may be a medical device, with its own regulation. In the
European Union, the [guidance on software](https://health.ec.europa.eu/document/download/b45335c5-1679-4c71-a91c-fc7a4d37f12b_en) counts among them what alerts of adverse interactions inside a clinical record, as
[explained of its first revision](https://www.nsf.org/au/en/life-science-news/mdcg-2019-11-rev-1-important-updates-for-medical-device-software-mdsw-manufacturers); other countries
draw the line elsewhere. It shows what was written, and the professional decides. The same goes for assistants: no artificial intelligence over a record. Changing it is a decision of its own, with whoever knows the rules of that country.

## Before the first real patient

In the program:

- **A reason to be with a patient in Enfermería** too, as [Medicina has it](ACCESS.md#a-reason-to-be-with-a-patient).
- A **second factor**, and a lock when nobody is at the screen.
- **Copies on another machine**, by themselves. There is one a day, and a way to check that it restores, but on the same disk.
- The log chained row by row, so taking one out by hand is seen.
- Of somebody who has died it is only written, and no appointment is given to them: those they had are cancelled by hand.

Outside of it, and none of it is code:

1. Somebody answers for the clinical side, and somebody for the data.
2. The law of the country is read by whoever knows it: records, personal data, signature, how long, prescriptions, and whether it is a medical device.
3. Clinical staff has gone through each screen with invented patients, and what can harm a patient has been written with what prevents it.
4. Somebody from outside has tried to break in.
5. The day without a system has been rehearsed.
6. It runs beside the way they work today, in one service, before replacing it.

## Later

[The rest of emergency](EMERGENCY.md#what-is-missing), admissions and beds, medicines and pharmacy, laboratory, imaging, cash desk, the family tree over Grafeno, and appointments in a calendar.
