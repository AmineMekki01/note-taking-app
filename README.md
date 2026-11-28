# Morrow

A small notes app for iPhone, Android and the web: notes with checklists, formatting, tags, reminders, search and an
archive. Built with Expo (React Native).

## Built by an AI crew

I didn't write this app by hand. It's the test project for **Crewroom**, a desktop app I'm building that runs AI agents
as a small dev team:

- a **lead** plans the work into tickets and asks me when something is unclear;
- **devs** build each ticket in its own branch, with tests;
- a **designer** writes a short brief before the work and checks the result after;
- a **reviewer** checks the code against every acceptance criterion;
- **QA** tests it in the browser and, when needed, in the iPhone Simulator, with screenshots as proof.

I give the ideas, answer the crew's questions and decide what gets merged. Every pull request in this repo was opened by
the crew, with what changed, how it was tested and what to check. This repo is where I try Crewroom on real work, so expect
rough edges here and there.

## Run it

```sh
npm install
npm run web      # in the browser
npm run ios      # in the iPhone Simulator (needs Xcode)
npm start        # Expo, then scan the QR code with Expo Go on your phone
```

## Tests

```sh
npm run test:e2e   # builds the web version and runs the end-to-end tests (Playwright)
```
