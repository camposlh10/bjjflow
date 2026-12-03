# BJJ Flow · Play Console "Data safety" answers

Play Console → Policy → App content → Data safety. Based on what the app and backend do today.

## Overview questions

| Question | Answer |
| --- | --- |
| Does your app collect or share any of the required user data types? | Yes |
| Is all of the user data collected by your app encrypted in transit? | Yes (HTTPS only) |
| Do you provide a way for users to request that their data is deleted? | Yes: in the app (Configurações → Excluir conta) and at the account deletion URL |
| Account creation methods | Username and password; OAuth (Google, Apple) |
| Account deletion URL | `https://backend-production-01001846.up.railway.app/privacidade#excluir-conta` |

"Shared" means sent to a third party for its own use. Service providers that process data for BJJ Flow (Railway hosting, Expo push, Resend email) don't count as sharing, so every row below is **Collected: yes · Shared: no**.

## Data types

| Category → type | Optional? | Purposes |
| --- | --- | --- |
| Location → Approximate location | Optional | App functionality (gyms near you). Processed ephemerally, not stored |
| Personal info → Name | Required | App functionality, Account management |
| Personal info → Email address | Required | App functionality, Account management, Developer communications |
| Personal info → User IDs | Required | App functionality, Account management |
| Personal info → Other info (belt, age, gender, city, bio) | Optional | App functionality |
| Health and fitness → Health info (pain and injury logs) | Optional | App functionality |
| Health and fitness → Fitness info (trainings, submissions) | Optional | App functionality, Analytics (your own stats) |
| Messages → Other in-app messages (direct messages, comments) | Optional | App functionality |
| Photos and videos → Photos | Optional | App functionality |
| Photos and videos → Videos | Optional | App functionality (gym wall posts) |
| App activity → Other user-generated content (posts) | Optional | App functionality |
| App activity → App interactions (likes, follows) | Optional | App functionality |
| Financial info → Purchase history (gym payments the gym records) | Optional | App functionality |
| App info and performance → none collected | — | — |
| Device or other IDs → Device or other IDs (push token) | Optional | App functionality (notifications) |

Not collected: precise location, contacts, calendar, audio, files, web browsing, crash logs, advertising ID.

## Other App content forms

| Form | Answer |
| --- | --- |
| Ads | No ads |
| App access | All functionality requires sign-in → add a demo login for reviewers (create a test account yourself; enter its email and password only in Play Console) |
| Content rating | Questionnaire: no violence, no sexual content, no gambling; **users can interact and share content** (yes), **shares location** (no, it's never shown to others), **digital purchases** (no) |
| Target audience | 18 and over |
| News app | No |
| Health apps | Mark "Fitness" features (training logs) if asked; not a medical app |
| Government app | No |
| Financial features | None |
