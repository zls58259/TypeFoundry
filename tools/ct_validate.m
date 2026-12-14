// Loads a font file with CoreText and prints its family, full name and glyph count.
// Usage: ct_validate /path/to/font.ttf
#import <Foundation/Foundation.h>
#import <CoreText/CoreText.h>

int main(int argc, const char *argv[]) {
    @autoreleasepool {
        if (argc < 2) {
            fprintf(stderr, "usage: ct_validate <font-file>\n");
            return 2;
        }
        NSString *path = [NSString stringWithUTF8String:argv[1]];
        NSData *data = [NSData dataWithContentsOfFile:path];
        if (!data) {
            fprintf(stderr, "cannot read %s\n", argv[1]);
            return 3;
        }
        NSArray *descriptors = CFBridgingRelease(
            CTFontManagerCreateFontDescriptorsFromData((__bridge CFDataRef)data));
        if (!descriptors || descriptors.count == 0) {
            fprintf(stderr, "CoreText could not create a font descriptor\n");
            return 4;
        }
        CTFontDescriptorRef descriptor = (__bridge CTFontDescriptorRef)descriptors[0];
        CTFontRef font = CTFontCreateWithFontDescriptor(descriptor, 12.0, NULL);
        if (!font) {
            fprintf(stderr, "CoreText could not create a font\n");
            return 5;
        }
        CFStringRef family = CTFontCopyFamilyName(font);
        CFStringRef full = CTFontCopyFullName(font);
        CFIndex glyphCount = CTFontGetGlyphCount(font);
        char familyBuf[512] = {0};
        char fullBuf[512] = {0};
        if (family) CFStringGetCString(family, familyBuf, sizeof(familyBuf), kCFStringEncodingUTF8);
        if (full) CFStringGetCString(full, fullBuf, sizeof(fullBuf), kCFStringEncodingUTF8);
        printf("family=%s\nfull=%s\nglyphs=%ld\n", familyBuf, fullBuf, (long)glyphCount);
        if (family) CFRelease(family);
        if (full) CFRelease(full);
        CFRelease(font);
        if (glyphCount <= 1) {
            fprintf(stderr, "font has no usable glyphs\n");
            return 6;
        }
        return 0;
    }
}
