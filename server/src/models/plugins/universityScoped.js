// A tripwire for multi-tenancy. Every query on a model with this plugin
// must say which university it is for:
//
//   Event.findOne({ _id: id, university: viewer.universityId })   // ok
//   Event.findById(id)                                             // throws
//
// System jobs that really work across universities (the cleanup timer,
// payment confirmation, the migration) opt out on purpose:
//
//   Event.find(filter).setOptions({ allUniversities: true })
//
// Forgetting the scope fails loudly in tests instead of quietly showing
// one university's events to another.
const QUERIES = [
  'countDocuments',
  'deleteMany',
  'deleteOne',
  'distinct',
  'find',
  'findOne',
  'findOneAndDelete',
  'findOneAndReplace',
  'findOneAndUpdate',
  'replaceOne',
  'updateMany',
  'updateOne',
];

module.exports = function universityScoped(schema) {
  schema.pre(QUERIES, function () {
    if (this.getOptions().allUniversities) return;
    if (!this.getFilter().university) {
      throw new Error(`${this.model.modelName} query without a university. Add one, or set { allUniversities: true } for system jobs.`);
    }
  });
  // Not used today; refuse it so nobody adds one without thinking.
  schema.pre('aggregate', function () {
    if (!this.options.allUniversities) {
      throw new Error(`${this.model?.modelName} aggregate needs a $match on university and { allUniversities: true }.`);
    }
  });
};
