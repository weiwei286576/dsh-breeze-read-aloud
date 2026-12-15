# Contributing

Contributions are welcome.

1. Open an issue or discussion for substantial changes first.
2. Keep the plugin dependency-free and run the offline tests before opening a
   pull request.
3. Do not include real API keys, account identifiers, local paths, or
   conversation text in source, tests, screenshots, or logs.

Run the tests with:

```sh
npm test
```

The suite uses fake credentials and mocked upstream responses. It does not
contact Breeze. Changes to the DSH-facing API should be checked against the
DSH version you used and noted in the pull request.
