# Emergency

What an emergency service has to write down in Ecuador, how it sorts who is seen first, and [what Grafiatris does of it](#what-there-is). [What is missing](#what-is-missing) is said too. Looked up on 1 January 2027.

Each thing says where it comes from:

- **Norm**: a rule of the Ministerio de Salud Pública (MSP). "Norm, by a copy" when only another institution's copy could be read.
- **Manchester**: what those who own or teach the method say.
- **Ours**: a decision of this project, that can be changed.

## The norms

| What                                                                         | Says                                                                                                                                                              | Read                                                                                                           |
| ---------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| Acuerdo 5169, operating guidelines of MAIS and RPIS, 2014, pp. 220–231       | The triage of the country: a **modified** Manchester, with five priorities                                                                                        | By a copy: [manual of the Hospital de Chone][chone], 2015                                                      |
| [Acuerdo 0091-2017][0091], referral between institutions, arts. 23 and 24    | Care comes before any paper or procedure. Who cannot solve it stabilises and refers with form 053. Who pays is asked in one working day, and told within three    | The text, digitised. **Whether it is still in force was not confirmed**: 00140-2023 deals with the same matter |
| Acuerdo 00140-2023, relations between the public network and the private one | An emergency, for payment, is priority I or II of that list                                                                                                       | Only as a [search result][140] tells it                                                                        |
| [Acuerdo 00115-2021][115], the clinical record, Registro Oficial 378         | Written while caring, when possible (art. 5). Who takes part is named, and signs by hand or electronically (art. 4). The emergency form is `SNS-MSP/HCU-form.008` | The articles. Its annex lists the forms by name, and does not show them                                        |

## Triage

### That of Ecuador

Norm, by a copy: the [manual of the Hospital de Chone][chone], read whole. The five priorities are lists of conditions, and not the flowcharts of Manchester:

| Priority | Colour | Who                                                           | Seen within                          | Where                                         | Conditions |
| -------- | ------ | ------------------------------------------------------------- | ------------------------------------ | --------------------------------------------- | ---------- |
| I        | Red    | Sudden and critical, about to die                             | 0 minutes                            | Resuscitation                                 | 61         |
| II       | Orange | Sudden and acute, with risk of death or serious complications | 10 minutes of arriving               | Immediate care                                | 77         |
| III      | Yellow | No risk of death nor of disabling sequelae                    | 1 hour                               | Observation                                   | 23         |
| IV       | Green  | Vital functions not compromised. Symptoms treated             | 120 minutes                          | Waiting room, first contact, then outpatients | 6          |
| V        | Blue   | The same, and the first level is where they belong            | No time: **referred to outpatients** | Outpatients of the first level                | 4          |

The times are in the table of its page 5, which cites the Iberoamerican triage manual of the OPS (2010), and the places in the drawing of its page 9. Conditions are counted line by line, the vital signs too.

- Priority I has limits of its own for heart rate, blood pressure, breathing and oxygen, for adults, infants and preschool children.
- **Five minutes at most**, in this order: airway, breathing and circulation; the reason; vital signs; the area where they go.
- **To everybody**, day and night. Nobody is turned away.
- **Who does it**: nursing, a paramedic, or somebody trained. That manual says never a physician; for payment, the
  [IESS](https://www.iess.gob.ec/es/servicios-de-salud1?_58_struts_action=%2Flogin%2Fopen_id) says that a physician is who qualifies the emergency. They are two acts, and two fields.
- Up to 4 hours in the emergency boxes; up to 12 under observation, and always less than 23.

The copies do not agree on every condition: that of the [ISSPOL][isspol] words several otherwise, and sets other limits for burns. And that of Chone **says some things against itself**, which whoever adopts it has to settle:

- «Trastornos de sensorio» is in I, and «Paciente con trastornos en el sensorio» in II.
- «Crisis de ansiedad» is in II and in III. «Coagulopatía» is twice in II. «Status convulsivo» is twice in I.
- Burns: over 20 % in the trauma of I, over 10 % or of the face further down in I, and under 10 % in the children of II.
- «Cualquier enfermedad en niños menores de 3 meses» is II, and «Problemas específicos en pacientes pediátricos», with no more, is I.
- From 6 to 17 years there are no limits of vital signs.

### That of Manchester

Five levels, with their colour and the longest wait for a first contact with a physician:

| Level | Colour | Name        | Minutes |
| ----- | ------ | ----------- | ------- |
| 1     | Red    | Immediate   | 0       |
| 2     | Orange | Very urgent | 10      |
| 3     | Yellow | Urgent      | 60      |
| 4     | Green  | Standard    | 120     |
| 5     | Blue   | Non-urgent  | 240     |

The minutes are from a [thesis of the Universidad de Quevedo][uteq] that cites the manual, and not from the manual. They change with the
country: the [guideline for hospital software][it] says that those of Spain, Portugal or the United Kingdom are of health policy. So they are
set in each centre.

It starts from one of [52 flowcharts](https://pmc.ncbi.nlm.nih.gov/articles/PMC13822053), one for each complaint. Each has its discriminators, from the most urgent down: the first that is true gives
the level.

What that guideline (German network, 2018) asks of the software:

- Flowcharts and discriminators **as they are**, in their order, with their explanations at hand, and chosen from a list: never free text.
- Level by level: the next is seen when everything in the one above has been ruled out.
- It is written: reason, flowchart, discriminator, level, vital signs, and pain as the patient says it and as others see it.
- **Before admission**, and without a case. If it is left halfway, it counts as the highest level not yet ruled out.
- Once finished it does not change: another one is made. Before, it points out what is missing or what would raise the level, **and the person
  decides**.
- If the time passes, a second triage. **It does not restart the wait**, and the first stays.
- A list with the time left, and a warning when it is over. Grey for who has no triage yet, with a warning at 10 minutes; white for who needs none.
- Eight times: arrival, admission, triage, second triage, first contact with a physician, start of treatment, end, and leaving.
- An audit at least each quarter: 2 % of the triages, and 10 or more of each person.

How good it is: nurses [agree moderately to substantially](https://www.ncbi.nlm.nih.gov/pmc/articles/PMC6053287/), and its [sensitivity was low](https://journals.plos.org/plosone/article?id=10.1371%2Fjournal.pone.0170811) in a prospective study. One more reason for it to order
the list, and not to decide.

### Whose it is

**The flowcharts and discriminators have owners, and are not in this repository.** Wiley licenses them for the Advanced Life Support Group and the
Manchester Triage Group. Their [page on licences][alsg] tells apart, as a search result has it, software that brings the content from software that
brings only the frame and lets its user add it. The page itself refused to be read, so **the terms, the price and who licenses the Spanish text have to
be asked** of `manchestertriage@alsg.org` before anybody loads them.

The list of Ecuador is another thing: it is part of a ministerial agreement, and **it is here** (`domain/clinic-triage-msp.ts`), as the Hospital de Chone copied it, with only plain slips of spelling corrected. As far as we
know, the law of Ecuador does not put the texts of its norms under copyright; that was not checked with a lawyer. No centre uses it until its direction says so.

## Form 008

`SNS-MSP/HCU-form.008/2021` was read whole on 1 January 2027, from a PDF that the owner of this project gave: two scanned sheets, hard to read in places. **Its instructions were not**, so
what each thing means is read from its name. The third sheet of that PDF is not of the Ministerio: it says of itself that it is a proposal that gathers what the form of 2008 asked and that of 2021 does not.

It is printed from an attention of emergency that ended, with **Imprimir formulario 008**. What was not written comes out blank and is never guessed, and the screen says when it went without the Unicódigo, the card of the
patient, who signs, the state on arrival, the leaving or the insurance. Each print is written in the log of who saw the patient. Code: `domain/clinic-form-008.ts`, `components/clinic/Form008.tsx`.

| Block                           | Where it is written                                                                                                                             |
| ------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| A Centre                        | The centre, and the patient. The history number is the identity card, as in [form 002](OUTPATIENT.md)                                           |
| B Admission                     | The patient, and the arrival: how they came, who tells it, who hands them over                                                                  |
| C Start                         | The attention: when it began, the state on arrival, the reason                                                                                  |
| D Accident, violence, poisoning | **Accidente o violencia**: its 23 boxes, when and where, custody, whether it was notified, alcohol on the breath                                |
| E Background                    | **Antecedentes**, by kind. A health problem coded S or T goes in trauma, P in paediatric, O or N70–N99 in gynaecological                        |
| F Present problem               | The present illness; and the results and the evolution, which have no block                                                                     |
| G Vital signs                   | **Each one as it was first measured** since they arrived, by the triage, nursing or the physician. Glasgow, pupils and refill are of the triage |
| H Examination                   | **Examen físico**: fifteen regions. What is of a system goes with its name                                                                      |
| I Trauma or critical            | **Trauma y lesiones**                                                                                                                           |
| J Pregnancy and birth           | **Embarazo y parto**, or that it does not apply                                                                                                 |
| K Tests                         | **Pedidos**: each order says which of the fourteen common ones it is; if it says none, it goes in «otros». An interconsultation is 15           |
| L, M Diagnoses                  | **Diagnóstico**: the presumptive ones, and the definitive ones                                                                                  |
| N Treatment                     | **Receta**, and then the directions                                                                                                             |
| O Leaving                       | **Egreso**, and whether they were under observation                                                                                             |
| P Who signs                     | The professional of the catalogue of the centre                                                                                                 |

What was decided here, and somebody who uses the form has to confirm:

- «Historia clínica en establecimiento» is yes if the institution had registered them before they arrived.
- Custody is an arrival in «otro transporte», and marks the custody of D if the attention does not say otherwise.
- A carné is that of a refugee or a visa. «No registra» of the civil status goes in NA.
- An insurance «FF. AA. o ISSPOL», an indirect one or an unknown one has no box: none is marked.
- Who leaves **against advice** has no box either: it is written in the observations.
- «No aplica» of the tests is marked when none was asked for.
- The condition by age in hours (H) is never marked: the hour of birth is not kept.

**What the form of 2008 asked** goes on a sheet of its own, which says that it is not of the official one: zone, last year passed, company, who sent them, cause, blood group, breathalyser, psychiatric
background, airway, temperature and how it was taken, a drawing with the injuries by their number, service that receives them and cause of death. The triage goes there too, for **no block of the official form asks for it**. The drawing is ours.

## What is reported

The yearly statistics of the INEC on resources and activities ask, in the [guide of 2021][ras], for the physicians that work in emergency. In its
index no block is of emergency attentions. What the MSP asks each month of an emergency service was not found.

## For other systems

- The [Encounter of FHIR R4](https://hl7.org/fhir/R4/encounter.html) has the class [`EMER`](https://hl7.org/fhir/R4/v3/ActEncounterCode/vs.html), the states `arrived`, `triaged` and `in-progress`, a `priority`, and where they came from and went
  to. [EC Core](INTEROPERABILITY.md#the-guide-it-follows) 0.3.0 has one profile for every attention, and nothing of triage.
- The triage is an `Observation`: LOINC [`11283-9`](https://loinc.org/11283-9), acuity at the first encounter. SNOMED CT would have `713009001` for Manchester, as
  [somebody says in a forum](https://chat-archive.fhir.org/stream/179166-implementers/topic/A.26E.20triage.2Fprioritization.html): to be checked.

## What there is

Ours, with what each thing rests on. It is the part **Emergencia**, off until whoever runs the installation turns it on. Code: `server/clinic/emergency.ts`,
`domain/clinic-emergency.ts`, `domain/clinic-urgent.ts`; tables: `migrations/0008_emergency.sql`, `0009_observation.sql`, `0010_emergency_rest.sql`.

1. **Arrival.** Nothing is required: **Registrar llegada** gives a number and the time. It may say how they came, who brings them, how to recognise them, what for, and who they are if it is known. Somebody unknown waits, is
   triaged and is seen, and is named later; an attention is written of a patient, who may be registered as unidentified. Up to 24 hours late.
2. **Triage.** Reason, airway, breathing and circulation; vital signs; Glasgow by parts, pupils and capillary refill if they are looked at. **A person chooses the level and writes why.** Nothing that is measured suggests one, warns of a value or
   changes it. Where the centre has a [list of conditions](#the-conditions-of-each-level), choosing one brings its level. With no vital sign it asks why, except in the first level.
3. **The board.** Who has no level first, since nobody knows; then by level, and then by arrival. It reads itself every half minute, and says who is over their time: that of their level, or that to have one.
   **All count from the arrival**, which is the stricter reading, and that of the norm for priority II.
4. **Second triage**, as many as needed. The first stays as it was, and the wait goes on. It is asked for once the time of the level is over, and again each time as much goes by.
5. **Care.** A physician says that they are seeing them, and writes the attention of Atención médica, which knows that it is of emergency and asks for [what form 008 does](#form-008). Nothing of that is required to end it.
   They may be put **under observation**, and stay on the board with the hour it began. Once they have been seen for 4 hours, or observed for 12, the board says so, and again at 23.
   **Where they are** is said at the triage and changed by nursing or a physician, from the areas of the centre.
6. **Leaving.** Home, outpatients, ward, referral, referral back or derivation (and where, and to which service), against advice, dead (and of what), left without being seen, written by mistake; stable or not; days of rest. It can be taken back for a day.
7. **The settings** of each centre, in **Configuración → Ajustes de emergencia**, by its direction: the times of each level (they begin with 10 minutes to have one, and with 0, 10, 60, 120 and 240), how long they may stay, the areas, the
   conditions and the screen of the waiting room. The five colours do not change. The 240 of the blue is of Manchester, for the norm gives none; the 10 to have a level is of its guideline.

### The conditions of each level

The direction chooses the list of the MSP, or loads one of its own, and answers for it: it says where it comes from and with what permission it is used, and that stays written. Without any, the level is chosen as it is.

- The file is a `.csv` or `.xlsx` whose first line names the columns: `nivel` (1 to 5, I to V, or the colour), `condición`, and if there are, `grupo` and `explicación`. Up to 3,000 lines. The order inside each level is kept.
- **The flowcharts of Manchester fit in it**, with the chart as `grupo` and the discriminator as `condición`, for a centre that has their licence.
- Whoever triages finds the condition by writing part of it. They go from the most urgent down. Another level than that of the condition asks why.
- The triage keeps what the condition said, its level and its list. A list that changes does not change the triages that were made.

### The waiting room

`/sala` shows the numbers that wait, those that were called in the last five minutes, and how long each colour waits at the most. **No name, no reason, and no level of anybody**, nor how many wait in each: of one alone it would say theirs. It
asks for no session, so the television of a room has none: it opens with a key in its address, after the `#`, which a browser sends to nobody. Another key shuts out the one before, and only its digest is kept.

### How it goes

**Estadísticas → Calidad de emergencia**, by quarter: how many came, left unseen, were triaged again or observed; the stay; and by level, the median and the longest wait and how many were seen in time. For whoever directs, and for nursing and medicine. It is of
nobody: numbers only. Of the red no part in time is said, since «at once» cannot be kept to the minute. Who still waits counts once their time is over. The times are those of today, also for what was before.

**The review**, as the guideline asks: 2 % of the triages of each person, and 10 at least. Somebody of nursing or medicine who did not make it sees the triage and the age, and neither who it is of nor who made it; they say what level they would give,
whether it is complete, and what they found. Which ones is not chosen by anybody. It is done once and not changed, and the direction sees only the count.

### Who does what

| Who            | Does                                                                                 | Sees                                                                                            |
| -------------- | ------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------- |
| **Admisión**   | Writes the arrival, corrects it, says who it is; that they left unseen, or a mistake | Who is there and their level. **Not the reason, nor what the triage says**                      |
| **Enfermería** | The same, and the triage                                                             | All of it but the attention                                                                     |
| **Medicina**   | All of it                                                                            | All of it. Of who left over a day ago, [with a reason](ACCESS.md#a-reason-to-be-with-a-patient) |
| **Dirección**  | The settings                                                                         | Nobody                                                                                          |

What is written is sealed with a key of each arrival, since there may be no patient yet. No triage nor arrival is deleted, and each change says who and when. In the
[file of the record](INTEROPERABILITY.md#the-record-as-a-file) the stay is an `Encounter` of class `EMER`, with when they came, were sorted, were seen and left, how they came and where they went; each attention is another one, part of it. Each triage is an `Observation` of its level,
with its condition, airway, Glasgow and the rest, and its vital signs apart. What form 008 adds goes in its note, in words, and the attention is marked as restricted when it tells of violence, custody,
alcohol, drugs or a pregnancy.

**Before using it with anybody real**, somebody who works in emergency has to go through it, and the centre has to say which triage it uses. With five levels, and the list of the MSP if it is chosen, **it is not the Manchester system**, and is not to be called so.

## What is missing

- **To warn of a vital sign** that the list puts in priority I: the list has no limits from 6 to 17 years, and where «lactante» and «preescolar» end is not said. Today those limits are conditions that a person chooses.
- **The level step by step**, as the guideline of Manchester asks: what was ruled out above is not written.
- **What is reported each month**, until what the MSP asks is known.

## To be obtained

- The instructions of form 008 of 2021, from ACESS or the MSP.
- Acuerdo 5169 itself, to check the list against it, and whether something has replaced it; and the text of 00140-2023.
- The answer of ALSG on the licence, and on the text in Spanish.
- What an emergency service reports each month to the MSP.
- Somebody who works in emergency, to go through this.

[chone]: https://hospitalgeneralchone.gob.ec/wp-content/uploads/2015/11/manual_de_sistema_de_triaje_manchester.pdf
[isspol]: https://isspol.org.ec/wp-content/uploads/2021/08/TRIAGE-MANCHESTER.pdf
[0091]: https://www.salud.gob.ec/wp-content/uploads/2014/05/Acuerdo-0091.pdf
[140]: https://www.studocu.com/ec/document/instituto-superior-tecnologico-luis-rogerio-gonzalez/lengua-y-literatura/reglamento-relacionamiento-final-mayo-20231-signed-firmado-signed-signed-signed-signed/66762281
[115]: https://derechoecuador.com/registro-oficial-no378-martes-26-de-enero-de-2021/
[uteq]: https://repositorio.uteq.edu.ec/server/api/core/bitstreams/480ac032-1495-42e8-9fd0-cc18b4a5ff44/content
[it]: https://www.triagenet.net/content/mts_it_specification_german.pdf
[alsg]: https://alsg.zendesk.com/hc/en-gb/articles/4405111382930--MTS-Licencing-Manchester-Triage-System-MTS-content
[ras]: https://www.ecuadorencifras.gob.ec/documentos/web-inec/Estadisticas_Sociales/Recursos_Actividades_de_Salud/RAS/2021/Guia_de_usuario_RAS_2021.pdf
