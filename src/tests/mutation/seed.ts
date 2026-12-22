import fc from "fast-check";

// The same generated inputs for every mutant: with random ones a mutant could survive one run and
// be killed in the next. Normal test runs keep their random seeds, so they go on exploring.
fc.configureGlobal({ ...fc.readConfigureGlobal(), seed: 20261222 });
