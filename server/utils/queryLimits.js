// Ceiling for list endpoints that return a collection straight to the client.
// Above this a screen needs pagination, not a bigger response.
const LIST_CAP = 500;

module.exports = { LIST_CAP };
