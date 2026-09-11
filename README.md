# Portal.akcoe

Build a production-ready College Management Portal (CMP) for a private College of Education in Nigeria. This system will serve students, lecturers, administrators, bursary staff, registry staff, HODs, Deans, ICT administrators, and management.



This is NOT a prototype. It must be designed to handle thousands of students and be scalable, secure, maintainable, and deployment-ready.





---



Technology Stack



Use the latest stable versions of:



React 19



TanStack Start (SSR + Server Functions)



TanStack Query



Tailwind CSS v4



TypeScript



Supabase PostgreSQL



Row-Level Security (RLS)



JWT Authentication



Vite 7



Framer Motion





The project must follow enterprise-level architecture with clean folder structures, reusable components, and modular development.





---



Authentication & Authorization



Implement secure authentication using Supabase Auth.



Users include:



Super Administrator



ICT Administrator



Registry Staff



Bursary Staff



Dean



Head of Department (HOD)



Lecturer



Student



Applicant





Each role must have separate permissions enforced by:



Database RLS



Server Functions



UI Guards





Never rely only on frontend protection.





---



Academic Structure



Create database tables and management interfaces for:



Faculties / Schools



Departments



Programmes



Levels



Academic Sessions



Semesters



Courses



Course Units



Course Categories



Course Prerequisites





Administrators must be able to:



Create



Activate



Archive



Close



academic sessions.



Never hardcode CURRENT_SESSION.





---



Admission Module



Implement:



Online Application



Applicant Dashboard



Application Tracking



Document Upload



Admission Processing



Admission Approval Workflow



Admission Letter Generation



Student Number Generation



Automatic Student Record Creation





---



Student Portal



Students should be able to:



View Profile



Update permitted information



Register Courses



Print Registration Slip



View Fee Status



Download Receipts



View Results



View GPA



View CGPA



View Academic Standing



Request Transcript



Receive Notifications



Download Academic History





---



Lecturer Portal



Lecturers should:



View Assigned Courses



Upload CA



Upload Exam Scores



Save Draft Results



Submit Results



Edit Results before approval



View Course Statistics



Print Result Sheets





---



Result Workflow



Implement an approval workflow.



Lecturer



↓



HOD



↓



Dean



↓



Registry



↓



Published



Students must NEVER see unpublished results.



Implement:



Result version history



Correction requests



Approval history



Audit logs





---



GPA System



Persist GPA.



Persist CGPA.



Persist Academic Standing.



Compute automatically after result approval.



Store historical GPA for every semester.



Generate transcript-ready data.





---



Course Registration



Students cannot register unless:



Fees verified



Registration period open



Maximum units not exceeded



Prerequisites satisfied



Carryover rules satisfied



Prevent duplicate registration.



Implement database triggers.



Implement RLS.



Implement frontend validation.





---



Financial Management



Implement:



Fee Structure



Payment Schedule



Payment Verification



Receipts



Outstanding Balance



Payment History



Support:



Remita



Paystack



Flutterwave



Webhook verification.



Never trust frontend payment confirmation.





---



Transcript System



Generate official transcript.



Include:



Every semester



Every session



GPA



CGPA



Academic Standing



Course history



Credit Units



Grade Points



PDF generation.





---



Administration



Admin Dashboard should manage:



Students



Applicants



Lecturers



Departments



Programmes



Courses



Sessions



Semesters



Payments



Results



Notifications



Audit Logs



Users



Roles



Permissions





---



Notifications



Email



SMS



In-app notifications



Notify users for:



Admissions



Payments



Course Registration



Results



Announcements





---



File Storage



Implement secure storage for:



Passport photographs



Admission documents



Certificates



Receipts



Transcripts



Student files



Use Supabase Storage with RLS.





---



Security



Implement:



Strict Row-Level Security



Ownership policies



Role policies



Audit logs



Activity tracking



Password reset



Email verification



Rate limiting



CSRF protection



Input validation



Server-side validation



Never expose student data to other students.



Never expose unpublished results.



Never use SELECT TRUE policies.





---



Reporting



Generate reports for:



Admissions



Students



Departments



Payments



Results



Graduation Lists



Carryover Lists



Outstanding Fees



Registration Statistics



Export:



PDF



Excel



CSV





---



Dashboard Analytics



Display:



Total Students



Applicants



Revenue



Outstanding Fees



Admissions



Results Pending



Published Results



Registered Students



Department Statistics





---



UI



Use an elegant modern academic design.



Primary Colors:



Dark Blue



White



Gold accents



Light Gray



Requirements:



Fully responsive



Accessible



Professional animations



Dark mode



Light mode



Print-friendly





---



Performance



Implement:



SSR



Lazy Loading



Code Splitting



Optimistic Updates



Caching



Database Indexes



Pagination



Infinite Scroll where appropriate





---



Database



Normalize the schema.



Avoid duplicated data.



Create proper foreign keys.



Create indexes.



Implement triggers.



Implement SQL functions.



Implement views.



Use migrations.





---



Production Readiness



Before completion:



Review every RLS policy.



Review security.



Review performance.



Review accessibility.



Review scalability.



Review database integrity.



Review error handling.



Run a production readiness audit.



The final product should be deployable immediately for use by a real Nigerian College of Education.





---

This project was built with [Lovable](https://lovable.dev).

**Live app**: https://www-akcoekano-com.lovable.app

## Build with Lovable

Continue developing this project in the [Lovable editor](https://lovable.dev/projects/efbe6ea3-5e1e-4384-8509-49ee803fd3bf).

- **Ship faster**: describe what you want to build and Lovable handles the code.
- **Stay in sync**: every change made in Lovable is committed straight to this repository.
- **Full ownership**: this code is yours. Push to `main` on GitHub and your changes sync back into Lovable, ready for your next prompt.

## Development

Prefer working locally? You need Node.js and npm — [install with nvm](https://github.com/nvm-sh/nvm#installing-and-updating).

```sh
git clone <this-repository-url>
cd <repository-name>
npm i
npm run dev
```
