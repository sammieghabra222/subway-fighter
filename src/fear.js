// How ordinary riders take fright. STUB: see Director for where it is called.
export class Fear {
  constructor(dir) {
    this.dir = dir;
  }
  // something frightening happened: kind is a key of FRIGHT in weapons.js, by is the Person who did it, or null for the player
  alarm(kind, pos, by) {}
  tick(dt, P) {}
}
