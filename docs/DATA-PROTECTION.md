# How the data of a patient is protected

What is in place, what it protects from, and what it does not. Who may see what is in [ACCESS.md](ACCESS.md); what goes out to other systems, in
[INTEROPERABILITY.md](INTEROPERABILITY.md). It describes the program: **it is not a certificate, and nobody has said that it complies with any law**.

## In the database

- **Each patient has a key**, and what is written of them is sealed with it (AES-256-GCM, `server/clinic/seal.ts`): who they are, background, nursing, medical care, the notes of
  their appointments, the reasons to open their record, and every earlier version. Each piece is tied to its patient and its place: moved elsewhere, it does not open.
- **Each arrival at emergency has one of its own**, since it may not be known who they are.
- **That key is sealed with the one of the installation**, `GRAFIATRIS_ENCRYPTION_KEY`. It can be changed: with the old one in `GRAFIATRIS_ENCRYPTION_KEY_PREVIOUS`, what it sealed is sealed again
  when the program starts. With a key that is not that of the database, nothing of a patient is opened or written.
- **They are found without their name being written**: by a keyed digest (HMAC-SHA-256) of each word and document, different in each institution.

**What is not sealed**, and whoever has the database can read: that a patient exists and the number of their record; with which centre, service and professional they had an appointment or an
attention, when, and how it ended; what nursing attended them for; who is family of whom, by their ids; the log of accesses; the accounts; and the catalogues, with the card, the licence,
the sex and the degree of the professionals. Of emergency: when they came, were triaged, seen and left, their number, level and area, and by whom; and what level a [review](EMERGENCY.md#how-it-goes) would have given, without its note.

## Who opens it

- **Nobody sees everything**, and the database refuses it too ([ACCESS.md](ACCESS.md)). Whoever runs the installation sees nothing of a patient.
- A physician who is not attending a patient **writes why** before opening their record, and somebody else reviews it.
- A session lasts twelve hours. Ten tries a minute on an account.

## What stays written

- **Every look is in the log** before it is shown, lists and searches too, and **Protección de datos** reads it.
- **Each export is written, every time**: _Exportó su historia clínica_, with who and when. So is each [form 002](OUTPATIENT.md) or [form 008](EMERGENCY.md#form-008) that is printed: _Imprimió el formulario de su atención_.
- The database refuses to change or delete the log and the earlier versions of a record.

## When it goes out

- **Only who may read a record exports it**: Medicina, with the same reason.
- **The file is not encrypted**, and the screen says so before. Out of here, whoever has it can read it: it is to be sent by a channel that protects it, and deleted afterwards.
- Its name has the number of the record, and not the name of the patient.
- **By [the door of other systems](INTEROPERABILITY.md#the-door) the same file goes out**, to who has an approved key and knows the document and the date of birth. The door is off at first. The key is kept as its digest.
- **It is marked as restricted** (`R` of HL7). So are, one by one, the attentions with a diagnosis of mental health, HIV or violence, by their code of ICD-10, and the same in the background; contraceptives; sexual and
  reproductive background; and who the patient is, when it says a gender identity or that they are a victim of violence, have a catastrophic illness, are deprived of liberty or are migrants. What a note says in its own words is not recognised: that is why the whole is marked.
- **A professional goes with their licence**, and with their own card only when they have none.
- The mark asks whoever receives it to take care. It does not force them.

## When it comes in

- **What another system wrote is sealed too**: with the key of the installation while nobody has said whose it is, and with that of the patient from then on. What it says of somebody's health is not shown to Admisión. That it came, from whom, when and its digest are not sealed.
- What is refused is deleted, and that it came stays. What was given to a patient by mistake is taken out of sight, and stays sealed.
- It is read as words, and nothing in it is run.

## When two records are one

What is of one is sealed again with the key of the other, in one transaction. Which two were joined, who asked and who approved are not sealed; what went from one to the other is.

## For studies

Data without identity is asked for by who sees no patient, measured, and approved by somebody else: [STUDIES.md](STUDIES.md). What it does not protect from is there too.

## Around it

- The database and Grafeno are in a network **with no way out to the internet**. Only ids go to Grafeno.
- The program listens only to its own machine unless it is told otherwise. **HTTPS is put in front of it** by a proxy or a tunnel.
- Its answers carry headers against being framed or loading anything from elsewhere (`lib/security-headers.ts`).
- **A copy a day**, checked, for fourteen days. The key is not in it: **without the key a copy is of no use**, so keep one of each, in different places.
- Official lists with owners (ICD-10, LOINC) are loaded by each installation and are not in the repository.

## What is missing

What stops it from having real patients is in [DESIGN.md](DESIGN.md#before-the-first-real-patient). Of data, above all: a second factor, copies on another machine, a reason in
Enfermería too, a log chained row by row, and the law of the country read by whoever knows it.
