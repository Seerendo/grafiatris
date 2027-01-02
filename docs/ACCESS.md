# Who may see what

There is no role for everything, and it is the database that refuses it, not only the screens.

## Who there is

This is how the roles come. [Each centre may change what they do](#the-roles-of-a-centre), all but **Dirección**, and make others.

| Who                       | Does                                                                                                                                             | Sees of a patient                                        |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------- |
| Runs the installation     | Accounts, centres, which parts are on, and the first direction                                                                                   | **Nothing**, and cannot have a role in a centre          |
| **Dirección** of a centre | Its team, its catalogues, how it goes in numbers, how its emergency works, its other centres, the log of what they do, the keys of other systems | Nothing, unless somebody else gives them another role    |
| **Admisión**              | Persons, patients and appointments; says who is there twice, and whose is what others sent                                                       | Who they are, and their appointments with the reason     |
| **Enfermería**            | What is measured and handed out; a record for whoever comes without one                                                                          | Who they are, the background and nursing                 |
| **Medicina**              | Attentions, prescriptions, orders; a record for whoever comes without one                                                                        | All of the clinical record                               |
| **Protección de datos**   | Looks at who opened a patient; approves studies, joined records and the keys of other systems                                                    | Who they are, and who looked at them; not what they have |
| **Investigación**         | Asks for [data without identity](STUDIES.md), and takes it once Protección de datos approves it                                                  | Nothing                                                  |

A role is **of a person in one centre**. Two roles in the same centre add up; one in a centre says nothing in another. The centres of
one institution share the patients, since the patient is one.

Everybody comes in to the same tree, with only the lines that are theirs: whoever runs the installation has **Administración** and nothing of care.

What each role comes with, and the list of all that can be given, are in [`src/domain/permissions.ts`](../src/domain/permissions.ts); what a centre changed is in the table `app_role`. Everything of a patient goes through one
door, [`src/server/clinic/door.ts`](../src/server/clinic/door.ts): is the part on, does this person have the key **in that centre**.

## The roles of a centre

In **Administración → Roles**, its direction sees what each role opens, module by module, and changes it. It makes others too, from nothing or as a copy of one: «Enfermería de noche», which also registers patients and gives appointments.

- **For one person, give them one more role**, in **Equipo**: they add up, and the form says all that they will be able to do together. **For all who have a role, change the role.**
- **A role may be given until a day and an hour**, for a shift or while somebody is away. From then on it opens nothing, at once and with nobody doing anything: it is looked at on every request. **Equipo** says until when, and afterwards that it ended, until the direction gives it again or saves without it. Without a date it lasts until it is taken away. The log says the date when the role is given, and has no line for the moment when it ends.
- **Dirección** is never given with a date, so that a centre is not left without it by the clock: the database refuses it.
- A change is of that centre and no other, and applies at once to whoever has the role, without signing in again.
- What something needs comes with it: nobody gives appointments without seeing who the patients are.
- A role that came with the system can be put back as it came. One made in the centre is deleted once nobody has it.
- **Dirección** is the same everywhere. To say who works in a centre, and as what, is only of it and goes in no other role: the database refuses it.
- **Nobody changes a role they have**, for it would be to give it to themselves: somebody else of the direction does.
- What was added and taken away is written in **Actividad**, with who did it.
- A part that is off in the installation opens nothing, even if the role has it, and the form says so.

To give **Atender y recetar** is to open the clinical record, with its reasons, to whoever has that role. The direction answers for who gets it: nothing checks that they are a physician.

## What keeps them apart

- Whoever runs the installation has no role in any centre, and whoever has one does not run it: two triggers of
  [`0001_core.sql`](../migrations/0001_core.sql) refuse it, even written by hand.
- **Nobody gives a role to themselves**: neither by the screen, nor in the table.
- From outside, a direction is given only to a centre that nobody directs and where there is no patient yet. From then on it names
  the others, or [it is handed over](#to-change-who-directs-a-centre). The database refuses the rest.
- **Whoever sets a password for somebody does not inherit what they see**: their roles wait until the direction of each centre
  confirms them. Otherwise it would be the way for whoever runs the installation to come in as a physician.
- Everything of it is in the log, which is only added to. Each direction sees that of its centre.
- Who looked at a patient is written before they are shown, also when it was in a list or a search: there, once an hour of each one.
  **Protección de datos** sees it with **Ver accesos**, from the list of patients or the record of one; that they looked is written too.

## To change who directs a centre

- **Whoever directs it hands it over** in **Equipo**, choosing themself: another person of the team takes it and they leave it, in the
  same moment and with why. Their other roles stay.
- **Whoever runs the installation only asks for it**, in **Centros → Pedir el relevo**: who leaves it, who takes it and why. Nothing
  changes until somebody of the centre approves it. Otherwise they could direct it with a second account, give **Medicina** to a third
  one and reach the records. It can be withdrawn while it waits, and there is one at a time.
- **Who approves it**: **Protección de datos** of the centre, or another person of its direction or of a centre over it. Only if there
  is nobody so, anybody of its team, whose role was given by a direction. Never whoever asks for it, takes it or leaves it, nor an
  account that is off, that has not chosen its password, or whose roles wait to be confirmed. They see it over everything else when they
  come in, with since when the account of whoever takes it is there.
- **A director whose password was set by somebody else** is confirmed in the same way, when nobody else directs the centre.
- **With nobody who can approve it**, it cannot be asked for: the account of somebody of the team has to be turned on first. If none is
  left, only whoever has the server can do it, in the database. Two people in **Protección de datos** avoid it.
- All of it is in the log and in the table `app_handover`, which does not change once it is answered.

**Dirección sees no patients**, and the screen says why under the menu. Whoever directs and also attends is given the other role by
another person of the direction. With only one, they first give **Dirección** to somebody they trust.

## A reason to be with a patient

**Medicina** opens a clinical record without being asked anything when the reason can be seen:

- an appointment of that patient in a centre where they practise, from the day before to three days ahead;
- that the patient is in emergency where they practise, or left it in the last day, **if it was somebody else who said that it is them**;
- an attention they wrote themself, at any time;
- that they have just registered the patient.

Otherwise they write why, and it opens for twenty-four hours, to them only. In the lists of the centre, what those patients came for
says _Reservado_. **Protección de datos** has the reasons in **Motivos de acceso**, with whether the patient was attended, and says
once whether each was justified; nobody reviews their own.

What each one sees in emergency [is there](EMERGENCY.md#what-there-is). Whoever left it over a day ago is part of their history: **Medicina** needs one of those reasons for it too.

## Other systems

[They come in by another door](INTEROPERABILITY.md#the-door), `server/clinic/gate.ts`, with a key that one person makes and another approves. They see only who they can name by document and date of birth, one at a time, and it is written in the log of
that patient. Each record they take goes to **Motivos de acceso** as if a physician had opened it.

## What it does not stop

- **Whoever has the server.** With the database and the file of the key, a record opens. Keep the key where whoever keeps the
  copies does not reach, and few people with access to that machine.
- **A role that is given too much.** One that attends and also reviews the accesses is possible, as it was to give both roles to one person. Nobody reviews their own, and it stays in the log.
- **Two people who agree, or one with two accounts.** Making a centre's direction out of a second account of one's own is possible
  only before the centre has patients, and it stays in the log: whoever begins to work there has to know who directs it.
- **A reason that is not true.** What is written opens the record at once, so an emergency never waits; it is the review that finds
  it. With nobody in **Protección de datos**, nobody reviews.
- **Another system that says what is not so.** Who asks and why is what it writes. Its key can be closed at once, and what it took is in the log.
- **The address of the screen of a [waiting room](EMERGENCY.md#the-waiting-room).** Whoever copies it sees the same numbers from anywhere, and nothing else. Another address shuts it out.
- **Curiosity in Enfermería.** They see the background and nursing of any patient of the institution. It is written down, and
  nothing asks why.

## Sessions

Twelve hours, and no longer by being used. Ten tries a minute on an account, sixty from an address. Turning an account off, or
setting its password, ends its sessions at once.
