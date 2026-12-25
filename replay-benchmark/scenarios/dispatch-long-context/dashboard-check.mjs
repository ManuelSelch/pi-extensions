// Exit 10 is a task verdict. Any other nonzero exit is a grader error.
try {
  await import('./check.mjs');
} catch (error) {
  if (error?.code !== 'ERR_ASSERTION') throw error;
  console.error(error.message);
  process.exitCode = 10;
}
