// Bound local work in addition to the deployment-wide firewall checks.
// Reserve before awaiting scrypt so concurrent failures cannot bypass the limit.
export class Attempts {
  private buckets = new Map<string, { count: number; until: number }>();
  private running = 0;
  private readonly window = 15 * 60 * 1000;

  retryAfter(slug: string, client: string, now = Date.now()) {
    const study = this.buckets.get(slug);
    const sender = this.buckets.get(slug + ":" + client);
    const until = Math.max(study && study.count >= 30 ? study.until : 0,
      sender && sender.count >= 5 ? sender.until : 0);
    return Math.max(1, Math.ceil((until - now) / 1000));
  }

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
