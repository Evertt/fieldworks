// Keep the frameworks as auto-link directives in the archive Tauri embeds in the iOS app.
@import Foundation;
@import Vision;
@import ImageIO;

size_t fieldworks_read_label(const uint8_t *bytes, size_t length, uint8_t *output, size_t capacity) {
    @autoreleasepool {
        NSData *data = [NSData dataWithBytesNoCopy:(void *)bytes length:length freeWhenDone:NO];
        CGImageSourceRef image = CGImageSourceCreateWithData((__bridge CFDataRef)data, NULL);
        if (!image) return 0;
        NSDictionary *info = CFBridgingRelease(CGImageSourceCopyPropertiesAtIndex(image, 0, NULL));
        CFRelease(image);
        NSUInteger width = [info[(__bridge NSString *)kCGImagePropertyPixelWidth] unsignedIntegerValue];
        NSUInteger height = [info[(__bridge NSString *)kCGImagePropertyPixelHeight] unsignedIntegerValue];
        if (!width || !height || width > 1600 || height > 1600) return 0;

        VNRecognizeTextRequest *request = [VNRecognizeTextRequest new];
        request.recognitionLevel = VNRequestTextRecognitionLevelAccurate;
        request.usesLanguageCorrection = NO;
        VNImageRequestHandler *handler = [[VNImageRequestHandler alloc] initWithData:data options:@{}];
        if (![handler performRequests:@[request] error:nil]) return 0;

        NSMutableArray<NSString *> *lines = [NSMutableArray array];
        for (VNRecognizedTextObservation *observation in request.results) {
            VNRecognizedText *candidate = [observation topCandidates:1].firstObject;
            if (candidate.confidence >= 0.35 && candidate.string.length && candidate.string.length <= 120) {
                [lines addObject:candidate.string];
                if (lines.count == 40) break;
            }
        }
        NSData *result = [NSJSONSerialization dataWithJSONObject:lines options:0 error:nil];
        if (result.length > capacity) return 0;
        [result getBytes:output length:result.length];
        return result.length;
    }
}
