export class CollectionVersionConflictError extends Error {
  constructor() {
    super('Collection was modified concurrently');
    this.name = 'CollectionVersionConflictError';
    this.statusCode = 409;
  }
}