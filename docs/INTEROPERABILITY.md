# Other systems

What was done so another health system can understand what is written here, why it is so, and what is missing. How the data is protected is in
[DATA-PROTECTION.md](DATA-PROTECTION.md).

## What there is

| What                     | Where                                                          | State                        |
| ------------------------ | -------------------------------------------------------------- | ---------------------------- |
| Codes of the catalogues  | `domain/clinic-standards.ts`, `server/clinic/catalog-start.ts` | Done                         |
| Who is who               | `domain/clinic-papers.ts`                                      | Done                         |
| A record as a file       | `server/clinic/fhir.ts`, `server/clinic/export.ts`             | Done: HL7 FHIR R4            |
| Data for studies         | `server/clinic/anonymous.ts`, [STUDIES.md](STUDIES.md)         | Done: a CSV without identity |
| Patients that are twice  | `domain/pairs.ts`, `server/clinic/pairs.ts`                    | Done: joined by two people   |
| Reading another system   | `server/clinic/fhir-read.ts`, `server/clinic/foreign.ts`       | Done: FHIR R4, kept apart    |
| A door for other systems | `server/clinic/gate.ts`, `server/clinic/systems.ts`            | Done: others call, we do not |

FHIR is the way out and in, and not the way of keeping.

## The guide it follows

**EC Core 0.3.0**, the draft of the national guide of Ecuador for FHIR R4, by Fabricio Salas (HL7 Ecuador), under
[CC-BY-4.0](https://creativecommons.org/licenses/by/4.0/). Its codes and addresses are used here with his agreement.

- It is a **draft**: its addresses (`https://hl7ecuador.org/fhir/ig/core`) are provisional and may change. They are all in one constant of `fhir.ts`.
- It was made for its version 0.3.0. A newer one is to be read, and the validator run again, before saying that it is followed.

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
- **A professional** has their card, their licence, their names apart, their sex, their degree with its number of SENESCYT and the account they come in with, all optional. Only who keeps the catalogue sees them, besides the names and card that [form 002](OUTPATIENT.md) asks of who attended.
- **A centre** has the code of the health authority and its tax number, its network, its type, its telephone and its address, optional too. The list of types is a working one of the guide, and not official. Whoever runs the installation writes them.
- **Urban parishes** are those of INEC. The list of limits of CONALI only has the seat of each canton: `parishOfLimits` gives it, and what was chosen stays.

## The record as a file

**Historia clínica → Exportar → Descargar archivo** gives one `Bundle` of type `collection`, with all the attentions that ended and not only
the hundred that the screen shows. A draft is not in it.

| Here                                    | In FHIR                                                                                                                                                                                                |
| --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Patient                                 | `Patient`: documents, number of the record, both surnames, social name, sex of the document and gender identity, address by INEC and its zone, ethnicity, disability, priority groups, death, contacts |
| Insurance                               | `Coverage`, with the membership number                                                                                                                                                                 |
| Centre, professional                    | `Organization` (network, type, telephone, address); `Practitioner` (surnames, sex, degree), and `PractitionerRole` with the specialty                                                                  |
| Room of the appointment                 | `Location`                                                                                                                                                                                             |
| Attention, medical or of nursing        | `Encounter` (of class `EMER` if it was in emergency), and a `Composition` with the note as it is read                                                                                                  |
| Diagnosis                               | `Condition`, with its code of ICD-10, how bad it is and since when                                                                                                                                     |
| What was measured                       | `Observation`, with LOINC and UCUM                                                                                                                                                                     |
| Prescription; orders and referrals      | `MedicationRequest`, with its code of ATC when it is written; `ServiceRequest`                                                                                                                         |
| Procedure of nursing; what it hands out | `Procedure`; `SupplyDelivery`                                                                                                                                                                          |
| Background                              | `AllergyIntolerance`, `Condition`, `Procedure`, `MedicationStatement`, `FamilyMemberHistory`, `Observation`                                                                                            |

How it decides:

- **Nothing is made up.** What has no code goes with its words; what is not known is said not to be (`data-absent-reason`). A date of birth worked out from an age goes as its year.
- **What the guide asks for is asked here.** What an allergy is to, and the code of ICD-10 of a health problem or a past illness, have to be said to add one. The rest is optional: risk and reaction of an
  allergy, since when (a year, a month or a day), how bad, ATC.
- **A profile is only claimed by what fulfils it.** What was written before those were asked, and what is written without a list of ICD-10 loaded, goes as plain FHIR, and the screen says how many there are.
- **The priority groups** are of three kinds: those that follow from the age and the disability, those the desk writes (deprived of liberty, migrant, disaster), and those of health that only who
  cares for them writes, in the background (pregnancy, catastrophic illness, violence).
- **Who has no identifier is only named.** A centre without its code or tax number, or a professional without a licence or a valid card linked to their account, goes as a name.
  The screen says which ones after the download, for them to be completed.
- **A card that the guide refuses** (wrong, or with a third digit over 5) goes as a document without authority.
- **The same thing has the same identifier each time**, so whoever receives a record twice can tell.
- **Whether a prescription is still taken is not known here**, so its status is `unknown`.
- **Which surname is the first** is said when they were written apart. Of whoever was registered before, both go together: splitting them would be guessing.
- **Four codes of SNOMED CT**: that of no known allergies, because the guide asks for it, and the three that FHIR takes for mild, moderate and severe. Nothing else depends on SNOMED.

What does not go out: the persons of the family (father, mother, spouse), who are other people with a record of their own; occupation, education and religion; the appointments;
what each thing said before it was corrected; and who looked at the patient.

## Patients that are there twice

**Duplicados → Buscar duplicados** compares everybody of the institution, when somebody of **Admisión** or **Protección de datos** asks for it, and shows up to a hundred pairs: the same number of document, or a name that is the same or nearly and a date of
birth that is the same, looks like it (one digit, or the day and the month swapped) or is not known. It says what is alike and what is not. **It joins nothing by itself.**

1. **Admisión** says that they are one, and which record stays; or that they are two, and that pair is not shown again.
2. **Protección de datos**, somebody else, approves it. The database refuses the same person.

What was done with them (attentions, nursing, appointments, records of other systems) goes to the record that stays, sealed again with its key, and the background of the other is added to its own. The
other record is closed, and not deleted: its number, its names and its documents lead to the one that stays, and who looked at it is seen from there. **Who they are is not mixed**: what is missing in the one that stays is
written by hand.

It is refused when they are of the same family, when their blood types contradict each other, or when the one that is closed already has another joined to it.
**Protección de datos can separate them**: what came from the other goes back to it, and what was written since then stays where it was written. Earlier versions of each
attention stay sealed with the key of the patient they were written under.

## The records of other systems

A file of HL7 FHIR R4 in JSON, a `Bundle` of one patient, up to 5 MB. Two ways in:

- **A physician brings it**: Historia clínica → De otros sistemas → Añadir un archivo.
- **Another system sends it** by the door. It waits in **Recibidos**, where Admisión sees whose it says it is, and nothing of their health, and says whose it is or that it is nobody's here. Of one that is refused only that it came is kept.

If the document is not the same, or something contradicts it, what differs is said and it has to be confirmed.

It is shown to who may read the clinical record, in it and while attending, **apart and as of others**: it does not enter the background, the allergies on top, the prescriptions nor what is exported from here. What a physician takes for true they write
themself. How it is read:

- Allergies, problems, medicines, vaccines, procedures, results, family, attentions and notes, as plain words. Nothing of it is run as a page.
- **What changes the meaning is said first**: ruled out, not confirmed, stopped, not to be given, a preliminary result, or something marked by its system as changing what it says (`modifierExtension`) that is not understood here.
- **What is not shown is counted**, by its name in FHIR, and so is what its own system says was written by mistake.
- A file that speaks of two patients is not taken.

## The door

The part **Otros sistemas** is **off** until whoever runs the installation turns it on. Then, in **Administración → Conexiones**:

1. **Dirección** creates a connection, says what it may do (ask, send, or both) and is shown its key, once. Only its digest is kept.
2. **Protección de datos**, somebody else, approves it. Before that the key opens nothing.
3. It lasts 365 days, and either of the two closes it at once.

The address is `https://<the installation>/api/fhir`, with the key in `Authorization: Bearer`. It is always used over HTTPS.

| Call                             | Body                                                                        | Gives                                                                      |
| -------------------------------- | --------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| `GET /metadata`                  |                                                                             | What it does (`CapabilityStatement`), without a key                        |
| `POST /Patient/_search`          | Form: `identifier=system\|value` and `birthdate=YYYY-MM-DD`, both and exact | Whether they are a patient here, and an id. Nothing else                   |
| `POST /Patient/<id>/$everything` | `Parameters` with `requester` and `reason`, as `valueString`                | The same file as Exportar, of who that system found in the last day        |
| `POST /Bundle`                   | The record of a patient                                                     | `201`, and it waits in Recibidos; `200` if that same file is there already |

The identifier is a card (`https://hl7ecuador.org/fhir/ig/core/sid/cedula`), a passport (`http://hl7.org/fhir/sid/passport-COL`) or a refugee card (`…/sid/documento-refugiado`).

- **It never lists anybody**, and who a patient is never goes in the address, which stays written in logs on the way.
- **After five wrong dates of birth for one patient in a day**, that system is told that they are not there. Sixty calls a minute for each system.
- **Each question is in the log of the patient**, with the name of the system, also when the date was wrong. Each record that goes out is besides in **Motivos de acceso**, with who asked and why, for Protección de datos to review.
- **Who asks is what the other system says**: its key is checked, and not the person behind it. Nor is their reason read before it is answered, so an emergency does not wait.
- What goes out is **the whole record of the institution**, and not only that of the centre that made the connection. Who approves it approves that.
- **Grafiatris calls nobody**: it has no way out to the internet. The other system asks and sends.

## Checking it

`tests/server/clinic-fhir.test.ts` checks it with invented patients, and leaves the files for the
[validator of HL7](https://confluence.hl7.org/display/FHIR/Using+the+FHIR+Validator), which needs Java:

```sh
FHIR_OUT=/some/folder node --experimental-strip-types --test tests/server/clinic-fhir.test.ts
java -jar validator_cli.jar /some/folder/*.json -version 4.0.1 -ig <the guide, compiled with SUSHI> -ig hl7.fhir.uv.extensions.r4#5.4.1
```

The validator asks a public server about the codes: **never give it the file of a real patient**.

On 1 January 2027, with the validator of that day, EC Core 0.3.0 and three files of invented patients (one with everything, one unidentified, one with old documents): **no errors**, and warnings. They are
of what this note says: no text for people in each resource, and what goes with its words because it has no code. That the file is right by its form does not say that another system accepts it: **none has read one yet**.

## Other standards

- **Analysers and older systems** speak HL7 v2 or ASTM. A connector in its own container, later, that puts the results as not validated.
- **Diagnoses.** ICD is loaded from the file the country uses, ICD-10 or ICD-11, and is not in the repository. WHO gives ICD-11
  [without the right to change it](https://www.who.int/publications/m/item/icd-11-terms-of-use-and-license-agreement).
- **SNOMED CT** needs a licence that depends on the country ([conditions](https://www.nlm.nih.gov/healthit/snomedct/snomed_licensing.html)). Nothing depends on it.
- **LOINC** for tests is optional. Its terms are to be read before including any of it.

## What is missing

1. **Another system, for real.** All of this was tried with invented patients and with calls made for the tests: no other system has used the door yet.
2. **Calling others** from here, and being told when something new is there. It would need a way out that there is not.
3. **The triage**, and how they left emergency: [they are not in the file yet](EMERGENCY.md#what-is-missing).
4. **Signing** what goes out, and certificates for each system besides its key.
5. **The parts of the guide whose module does not exist here**: laboratory (`LaboratoryResult`, `LaboratoryReport`, `Specimen`), `Immunization`, `HealthcareService` and `Provenance`. What a physician
   copies of a result goes as an `Observation` with its words.

One thing is a question for the guide and not for here: it refuses an identity card whose third digit is over 5. Such a card is still taken, so that nobody is left without being registered, and goes
out as a document without authority.
