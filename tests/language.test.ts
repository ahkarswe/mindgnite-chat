import { describe, expect, it } from 'vitest';
import { detectLanguage } from '../backend/src/services/wordpress.service';

describe('Language Detection', () => {
  it('detects Myanmar text', () => {
    expect(detectLanguage('Azure Storage ဆိုတာ ဘာလဲ')).toBe('my');
    expect(detectLanguage('မင်္ဂလာပါ')).toBe('my');
  });

  it('detects English text', () => {
    expect(detectLanguage('What is Kubernetes?')).toBe('en');
    expect(detectLanguage('How to configure Terraform state in AWS S3')).toBe('en');
  });
});
