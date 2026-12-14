# APNASTAY agents

The one-property pilot covers four workflows:

- **Marketing and lead intake** is implemented for website enquiries. Published APNASTAY properties route to their assigned Property Admin and the Super Admin inbox. Eligible listing-only properties route to their own partner owner. The intake records attribution from tagged listing links and a separate availability email preference. Staff can reply and mark each enquiry as new, contacted, or closed.
- **PG discovery and visits** uses the guided search at `/find-a-pg`. It matches location and budget against currently available, priced room options at published PGs that accept enquiries. It carries the target move-in date to the visit form. The assigned staff member or partner owner receives the preferred visit date and time window in Enquiries, agrees on a time by email, and records the decision in the inbox.
- **Vacancy follow-up** saves the requested move-in and follow-up dates, then checks inventory again when the alert is due.
- **Tenant support and maintenance** answers property questions, helps submit requests, and shows ticket status.

Lead intake uses the existing website form and database. Inbox reads and status changes are scoped on the server. Repeated submissions with the same request key create one row. Separate messages from the same email to the same property are kept and flagged. Sending availability alerts and connecting advertising or messaging platforms belong to later workflows.

The discovery workflow uses the app’s inventory and database without an external AI or calendar service. The property team handles visit email replies, confirmations, and cancellations. Visit requests do not reserve a room or promise future availability.
