// The people who use the app are in US Eastern time: every test runs on a New York clock, so a
// day boundary that only goes wrong in the evening there (when the UTC date is already tomorrow)
// fails here too. Set before the workers start, which inherit it.
module.exports = () => {
  process.env.TZ = "America/New_York";
};
