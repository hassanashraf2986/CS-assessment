# UK patient data law and how the portal handles it

**Why this document exists:** the brief says to treat the data as real patient data. This links each UK rule to something the portal does, and separates that from what the clinic must do.

Checked on 25 December 2026. This is a design guide, not legal advice. The clinic's data protection and clinical safety leads must confirm it before real use.

## The short version

1. Health data is **special category data**, so it needs a lawful basis and an extra condition.
2. Only people bound by confidentiality who need the data for care should see it.
3. The clinic must be able to prove who saw or changed what.
4. A portal that flags results may also count as a **medical device**. The clinic should settle this before real use.

## The law

| Rule | What it asks for | What the portal does | What the clinic must do |
|---|---|---|---|
| [UK GDPR Article 5][a5]: principles | Use only what is needed, keep it accurate and secure, and be able to prove it | Collects only the fields the labs send; holds doubtful records; keeps originals; records activity | Tell patients how their data is used |
| [UK GDPR Article 9(2)(h) and 9(3)][a9]: health data | Allows use for diagnosis and care by people under a duty of secrecy | Only named Doctor and Lab Staff accounts can sign in | Choose and record its Article 6 lawful basis as well |
| [Data Protection Act 2018, Schedule 1 paragraph 2][s1] and [section 11][s11] | Covers medical diagnosis and health care, under a health professional or someone who owes confidentiality | Roles limit access to each person's task | Put confidentiality terms in staff contracts |
| [UK GDPR Article 25][a25]: privacy by design | Build in protection and show the minimum by default | Lab Staff can't browse results; doctors can't see uploads | Review roles from time to time |
| [UK GDPR Article 32][a32]: security | Suitable security, such as encryption, recovery and regular testing | See [SECURITY.md](SECURITY.md) | Encrypted hosting, backups and restore tests |
| [UK GDPR Article 33][a33] and [Article 34][a34]: breaches | Report a risky breach within 72 hours where feasible; tell patients if the risk to them is high | The audit log shows which records were opened and by whom | Have a breach plan and make the report |
| [UK GDPR Article 35][a35]: impact assessment (DPIA) | Required for large-scale use of health data | These documents supply most of the technical content | Complete a DPIA before going live |
| [UK GDPR Article 30][a30]: records of processing | Keep a written record of how data is used | The data list below is a starting point | Maintain the record |
| [Data Protection Act 2018, section 164A][s164a]: complaints | Make complaining easy and acknowledge within 30 days. In force since 19 June 2026 | Not part of the portal | Provide a complaints route |
| Common law duty of confidentiality | Information given in confidence is shared only for care, with consent, or where the law allows | Role limits and activity records | Staff training |

**Recent changes:** the [Data (Use and Access) Act 2025][duaa] moved the Information Commissioner's role to a new body, the **Information Commission**, on 30 September 2026. The Act also lets [information standards][s121] apply to companies that supply IT to health and social care in England, in force since 5 February 2026.

## Health sector rules

| Rule | Why it matters here |
|---|---|
| [Caldicott Principles][cald] | Eight principles for confidential patient information, including need-to-know access, using the minimum, and sharing when care needs it |
| [Records Management Code][rmc] | Search results for the official schedule give 8 years for adult health records not covered by another section. The portal never deletes automatically; the clinic sets the final period |
| [DCB0129 and DCB0160][dcb] | Clinical safety standards for the maker and the user of health IT. They were under national review in 2026. Our issue list in [VALIDATION.md](VALIDATION.md) is a starting point for a hazard log |
| [DSPT and the NHS MFA policy][mfa] | Security self-assessment and MFA rules for organisations working with the NHS. MFA is built in |

## Is it a medical device?

**Possibly, and the clinic should get this confirmed.** The [MHRA's guidance][mhra] says decision support software is usually a medical device when it applies automated reasoning, "such as a simple calculation". It also says software may be a device if the health professional doesn't review the raw data. Calculations that a user can easily check are less likely to count.

The portal is therefore designed so a doctor can check every flag:

- the lab's original value and unit are always shown;
- the conversion and the exact range used are shown;
- the flag never decides treatment, and nothing is marked reviewed automatically.

This lowers the risk. It doesn't settle the question.

## What we store

| Data | Why | Who sees it |
|---|---|---|
| NHS number, name, date of birth | Match each result to the right patient | Doctors; Lab Staff only in held records |
| Results and original records | Care, and proof of what the lab sent | Doctors see results; Lab Staff see held records |
| Staff name, email, role | Sign-in and accountability | Doctors see who opened or reviewed a result |
| Audit entries, including IP address | Accountability and breach investigation | Administrator |

We don't collect addresses, phone numbers or anything the labs don't send. There are no analytics, adverts or outside services. The only cookie is the one needed for sign-in. The browser also keeps the time the portal was last used, so that it can warn before signing someone out.

## Patients' rights

| Request | How it would be handled |
|---|---|
| See their data | The administrator finds all records by NHS number |
| Correct a mistake | The lab sends a corrected result under a new ID; the original stays for safety |
| Delete data | Usually limited for health records that must be kept. The clinic decides each case |

## During development

- Lab files, databases and `.env` are ignored by Git. Tests use made-up patients.
- Documents refer to records by lab ID, never by patient name or NHS number.
- AI tools were used on this project, and they read the sample files. That is acceptable **only because the brief says the patients are fictional**. Real patient data must not be given to an AI tool without the clinic's approval and a suitable contract.

## Not confirmed

- The audit log retention period, and any separate rule for pathology reports: the NHS pages refused automated access. Check the [Records Management Code][rmc].
- Whether DCB0129 and DCB0160 bind a fully private clinic. Ask NHS England or a clinical safety officer.
- The regulator's own pages could not be opened, so the points above rely on the legislation itself.

[a5]: https://www.legislation.gov.uk/eur/2016/679/article/5
[a9]: https://www.legislation.gov.uk/eur/2016/679/article/9
[a25]: https://www.legislation.gov.uk/eur/2016/679/article/25
[a30]: https://www.legislation.gov.uk/eur/2016/679/article/30
[a32]: https://www.legislation.gov.uk/eur/2016/679/article/32
[a33]: https://www.legislation.gov.uk/eur/2016/679/article/33
[a34]: https://www.legislation.gov.uk/eur/2016/679/article/34
[a35]: https://www.legislation.gov.uk/eur/2016/679/article/35
[s1]: https://www.legislation.gov.uk/ukpga/2018/12/schedule/1
[s11]: https://www.legislation.gov.uk/ukpga/2018/12/section/11
[s164a]: https://www.legislation.gov.uk/ukpga/2018/12/section/164A
[duaa]: https://www.gov.uk/guidance/data-use-and-access-act-2025-plans-for-commencement
[s121]: https://www.legislation.gov.uk/ukpga/2025/18/schedule/15
[cald]: https://www.gov.uk/government/publications/the-caldicott-principles
[rmc]: https://digital.nhs.uk/data-and-information/information-governance/guidance/records-management-code-of-practice/appendix-ii/retention-schedule-care-records
[dcb]: https://www.england.nhs.uk/long-read/national-review-of-clinical-risk-management-standardsdcb0129-and-dcb0160-supporting-information/
[mfa]: https://digital.nhs.uk/cyber-and-data-security/guidance-and-resources/multi-factor-authentication-mfa-policy/guide-to-multi-factor-authentication-policy
[mhra]: https://assets.publishing.service.gov.uk/media/6abf6c8c943e890cb55e5e52/Medical_device_stand-alone_software_including_apps__including_IVDMDs.pdf
