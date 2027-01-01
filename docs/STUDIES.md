# Data for studies

How a file without identity is made, what is measured of it, and what it does not protect from. It describes the program: **nobody has said
that it complies with any law, nor does it take the place of an ethics committee**.

## Who does what

| Who                      | Does                                                                                                |
| ------------------------ | --------------------------------------------------------------------------------------------------- |
| **Investigación**        | Says what for, which months and which data. Sees no patient, before nor after                       |
| The server               | Reads the attentions of that centre, leaves out who they are, groups the rest and measures it       |
| **Protección de datos**  | Sees what for, the measures and what the file has, and approves it or not. Nobody reviews their own |
| **Investigación**, again | Takes the file, only who asked for it                                                               |

Asking, reviewing and each time it is taken go to the log of the centre. The file is made when it is asked for and is the same one that is approved: its digest is kept and looked at.
It is sealed in the database with the key of the installation, and emptied when it is refused or after thirty days. The copies of each day keep it for as long as they last.

## What goes out

A CSV with a row for each finished attention, and only what was chosen of this:

| Column                         | Says                                                               |
| ------------------------------ | ------------------------------------------------------------------ |
| `edad`                         | A group of ages on the day of the attention. Over 85, all together |
| `periodo`                      | Month, quarter or year                                             |
| `sexo`, `provincia`, `zona`    | Of the record. Where they live is never closer than the province   |
| `diagnostico_cie10`            | Three characters of the main diagnosis: E11, and not E11.9         |
| `certeza`, `curso`, `consulta` | Of that diagnosis and that attention                               |

**What is not in that list does not go out**: names, documents, numbers, dates, centre, professional, and anything written by hand, a diagnosis without a code included. Nor does it say that two rows are
of the same patient: with that, several visits together would tell who somebody is. The rows are in alphabetical order, and not in the one they were written.

## How nobody is left alone

`server/clinic/anonymous.ts`, and the numbers are in `domain/studies.ts`:

1. **Each combination** of age, period, sex, province and zone is of **eleven patients or more** (k-anonymity). Patients are counted, and not rows: somebody who came forty times is one.
   Eleven is a highest risk of 0.09.
2. **In no combination do more than four in five share a diagnosis**: otherwise, knowing that somebody is in it would tell what they have.
3. **A diagnosis of fewer than eleven patients** says only its chapter, and if that is rare too, _Poco frecuente_.
4. It tries every way of giving less detail, the one that loses least first, until at most one attention in twenty has to be left out. Those are left out. If there is no way, there is no file.

The months are whole and over, so the same one asked for twice does not differ in who came yesterday.

## What is measured

Patients and attentions, those left out, the smallest group, the **highest risk** of being right about who somebody is (one over that group), the **average** one (groups over patients), and how many diagnoses
say less. It is of somebody who knows the age, the sex, where they live and when they came.

## What it does not protect from

- **Whoever knows more.** Somebody who attended the patient may recognise a row by its diagnosis. Do not give **Investigación** to whoever sees patients in that centre: the program does not refuse it.
- **Two files together.** What one leaves out may be told by another with other months or columns. Whoever reviews is told how many were approved of the same months; the program does not compare them.
- **What is left out is not by chance**: they are those of rare ages, places and diagnoses. A study has to say so, with the numbers of the screen.
- **Certainty, course and first time** are not in the groups: they are supposed to be known only by who has the record.
- **Sensitive diagnoses** (HIV, mental health, violence) go out like the others when enough patients have them. It is for whoever reviews.
- **What is done with it outside.** It is to be agreed in writing before approving it.
- The name and the purpose of the study are not sealed: no patient is to be named in them.

## What is missing

Following a patient in time, secondary diagnoses, medicines and measures: each one makes people easier to recognise, and needs its own measure. Comparing a file with the ones before it. A budget of what has been told of each centre.
