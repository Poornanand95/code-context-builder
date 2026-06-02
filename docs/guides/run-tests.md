# Run Tests

This guide shows how to run and understand the test suite.

## 1. Go to the project root

```bash
cd /Users/poornanand.verma/self-tech/code-context-builder
```

## 2. Run all tests

```bash
npm test
```

## 3. What the tests cover

Current tests validate:
- scope is required before SDK use
- developer and repo isolation works
- hybrid retrieval returns lexical and graph matches
- SQLite persistence works across reopen
- repo scanning creates file, symbol, and import edges
- CLI works end to end
- optional AI adapter can be enabled without affecting default mode
- benchmark reporting works

## 4. What success looks like

You should see all tests pass.

Example outcome:

```text
# pass 9
# fail 0
```

## 5. If a test fails

Check these first:
- Are you running from the project root?
- Are you on Node.js 22+ and does `node -v` and `npm -v` work?
- Did you edit source files without updating docs or tests?

## 6. Re-run after changes

Whenever you change:
- retrieval logic
- storage logic
- scanner logic
- CLI behavior
- optional AI behavior

run:

```bash
npm test
```
