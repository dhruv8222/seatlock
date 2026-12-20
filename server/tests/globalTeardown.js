module.exports = async () => {
  await globalThis.mongo.stop();
};
