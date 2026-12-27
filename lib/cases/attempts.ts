// Local single-process guard. Multi-instance hosts also need a shared edge limit.
// Reserve before awaiting scrypt so concurrent failures cannot bypass the limit.
export class Attempts {
  private buckets = new Map<string, { count: number; until: number }>();
  private running = 0;
  private readonly window = 15 * 60 * 1000;

  reserve(slug: string, client: string, time = Date.now()) {
    if (this.running >= 2) return;
    for (const [key, bucket] of this.buckets) {
      if (bucket.until <= time) this.buckets.delete(key);
    }
    const keys = [slug, slug + ":" + client];
    const buckets = keys.map((key) =>
      this.buckets.get(key) ?? { count: 0, until: time + this.window },
    );
    if (buckets[0].count >= 30 || buckets[1].count >= 5) return;
    this.running++;
    buckets.forEach((bucket, i) => {
      bucket.count++;
      this.buckets.set(keys[i], bucket);
    });
    return (success: boolean) => {
      this.running--;
      if (success) buckets.forEach((bucket) => bucket.count--);
    };
  }
}
