import { Injectable } from '@nestjs/common';
import { createReadStream, ReadStream } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { AppConfig } from '../config/app-config.service';

/** Saqlash abstraksiyasi: MVP'da lokal disk (Docker volume), keyin S3-mos (MinIO / Yandex Object Storage). */
export abstract class FileStorage {
  abstract put(key: string, data: Buffer): Promise<void>;
  abstract stream(key: string): ReadStream;
}

@Injectable()
export class LocalFileStorage extends FileStorage {
  private readonly root: string;
  constructor(config: AppConfig) {
    super();
    this.root = resolve(config.get('UPLOAD_DIR'));
  }

  private path(key: string): string {
    if (!/^[a-z0-9-]+\.(jpg|png|webp)$/.test(key)) throw new Error('invalid key');
    return join(this.root, key.slice(0, 2), key);
  }

  async put(key: string, data: Buffer): Promise<void> {
    const p = this.path(key);
    await mkdir(join(this.root, key.slice(0, 2)), { recursive: true });
    await writeFile(p, data, { flag: 'wx' });
  }

  stream(key: string): ReadStream {
    return createReadStream(this.path(key));
  }
}
