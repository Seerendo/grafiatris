# Design

What there is, why it is so, and what is missing. Who may see what is in [ACCESS.md](ACCESS.md).

## Rules

- **Nothing of a patient is deleted.** What is no longer so is ended or corrected, and what it said stays. The database refuses the rest.
- **Every write is one transaction**, and says which version it saw: two people on the same thing do not overwrite each other.
- **Sealed by patient.** What is written of somebody is sealed with a key of theirs, itself sealed with that of the installation. Names and
  documents are found by a keyed digest of each word, so the search is by whole words or their beginning. Those digests tell which patients
  share a name to whoever has the database, though not which name.
- **What is off costs nothing.** Admission, appointments, nursing and care are turned on one by one.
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
| Lists        | `server/clinic/codes.ts`                      | ICD-10 and LOINC, loaded from their official file by a direction. **They are not in this repository**: their texts have owners                                       |

A patient's page is only of who they are. What each part knows of them is in that part.

## The codes of the catalogues

Those that [FHIR R4](https://hl7.org/fhir/R4/terminologies-systems.html) says for each datum (`domain/clinic-standards.ts`), so two systems mean the same by them:

| Catalogue              | Codes                                                                         | With a code of its own               |
| ---------------------- | ----------------------------------------------------------------------------- | ------------------------------------ |
| Types of document      | `v2-0203`: `NI`, `PPN`, `VS`, `PI`, `U`                                       | Refugee card                         |
| Relations              | `v3-RoleCode`; `v3-RoleClass` for a carer and `v2-0131` for who is not family |                                      |
| Marital status         | `v3-MaritalStatus`, and `UNK` of `v3-NullFlavor`                              |                                      |
| Religion               | `v3-ReligiousAffiliation`                                                     | None, Deism                          |
| Languages              | BCP 47                                                                        |                                      |
| Countries, nationality | ISO 3166                                                                      | Arab, Korean: neither is one country |
| Places of attention    | `v3-RoleCode` of a location, and `VR` of `v3-ActCode`                         | Shelter, foster home, street         |
| Types of appointment   | `v2-0276`                                                                     |                                      |

A line says which one it is, and a new one may take any of theirs. Two lines may be the same for a standard, as living together and doing so by law.
What a patient has is the id of a line, so changing its code changes nothing of them, and a code that somebody had written is kept. **What has
no equal is not given the nearest one**: education (HL7 joins the level and whether it was finished), ethnicity, occupation,
insurance, prefixes and suffixes (plain text in FHIR), provinces, cantons and parishes (INEC). Procedures, contraceptives, reasons and
specialties are SNOMED CT in FHIR, which needs a licence of the country. Of sex, `transfemale` and `transmale` are `transgender-female` and `transgender-male`
of `gender-identity`, which R4 keeps apart from `gender`.

## Who is who for another system

- **The identity card** of Ecuador has its province and its check digit looked at. It tells a mistake in writing, and not whether the card is of who shows it.
- **A passport** says the country that issued it: two countries may give the same number.
- **Whoever shows nothing** has a provisional code made here, or the one of 17 characters they bring. Somebody unidentified is given one when they are saved, and keeps it when they are named.
- **What was kept before** any of this was asked is left as it is, until somebody changes it.
- **A professional** has their card, their licence and the account they come in with, all optional. Only who keeps the catalogue sees them.
- **A centre** has the code of the health authority and its tax number, optional too. Whoever runs the installation writes them.
- **Urban parishes** are those of INEC. The list of limits of CONALI only has the seat of each canton: `parishOfLimits` gives it, and what was chosen stays.

## What must be right in each part

- **Patients.** Before creating one, it searches: same document, or similar name and date of birth. Whoever arrives without identification is admitted at once as unknown, and is
  identified later. A newborn is linked to their mother.
- **Triage.** The scale is configured (five levels at first). It orders the list; it does not decide.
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

## Other systems

- **FHIR R4** as the way out and in, not as the way of keeping. First, exporting the record of a patient; then an API with its own door, keys and log. The names and statuses of the tables were chosen to map to it.
- **Analysers and older systems** speak HL7 v2 or ASTM. A connector in its own container, later, that puts the results as not validated.
- **Diagnoses.** ICD is loaded from the file the country uses, ICD-10 or ICD-11, and is not in the repository. WHO gives ICD-11
  [without the right to change it](https://www.who.int/publications/m/item/icd-11-terms-of-use-and-license-agreement).
- **SNOMED CT** needs a licence that depends on the country ([conditions](https://www.nlm.nih.gov/healthit/snomedct/snomed_licensing.html)). Nothing depends on it.
- **LOINC** for tests is optional. Its terms are to be read before including any of it.

## Before the first real patient

In the program:

- **A reason to be with a patient in Enfermería** too, as [Medicina has it](ACCESS.md#a-reason-to-be-with-a-patient).
- A **second factor**, and a lock when nobody is at the screen.
- **Copies on another machine**, by themselves. There is one a day, and a way to check that it restores, but on the same disk.
- The log chained row by row, so taking one out by hand is seen.
- Joining two records of one person, and somebody who has died.

Outside of it, and none of it is code:

1. Somebody answers for the clinical side, and somebody for the data.
2. The law of the country is read by whoever knows it: records, personal data, signature, how long, prescriptions, and whether it is a medical device.
3. Clinical staff has gone through each screen with invented patients, and what can harm a patient has been written with what prevents it.
4. Somebody from outside has tried to break in.
5. The day without a system has been rehearsed.
6. It runs beside the way they work today, in one service, before replacing it.

## Later

Admissions and beds, medicines and pharmacy, laboratory, imaging, cash desk, the family tree over Grafeno, and appointments in a calendar.
