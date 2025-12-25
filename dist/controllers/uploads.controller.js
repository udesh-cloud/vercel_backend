"use strict";
var __awaiter = (this && this.__awaiter) || function (thisArg, _arguments, P, generator) {
    function adopt(value) { return value instanceof P ? value : new P(function (resolve) { resolve(value); }); }
    return new (P || (P = Promise))(function (resolve, reject) {
        function fulfilled(value) { try { step(generator.next(value)); } catch (e) { reject(e); } }
        function rejected(value) { try { step(generator["throw"](value)); } catch (e) { reject(e); } }
        function step(result) { result.done ? resolve(result.value) : adopt(result.value).then(fulfilled, rejected); }
        step((generator = generator.apply(thisArg, _arguments || [])).next());
    });
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.uploadResume = exports.uploadBanner = exports.uploadAvatar = void 0;
const uploadAvatar = (req, res) => __awaiter(void 0, void 0, void 0, function* () {
    try {
        const file = req.file;
        if (!file) {
            return res.status(400).json({ message: 'No file uploaded.' });
        }
        // Build a public URL for the uploaded file
        const host = req.protocol + '://' + req.get('host');
        const publicUrl = `${host}/uploads/avatars/${file.filename}`;
        return res.status(200).json({ message: 'Upload successful', url: publicUrl });
    }
    catch (err) {
        console.error('Upload error:', (err === null || err === void 0 ? void 0 : err.message) || err);
        return res.status(500).json({ message: 'Upload failed', error: err === null || err === void 0 ? void 0 : err.message });
    }
});
exports.uploadAvatar = uploadAvatar;
const uploadBanner = (req, res) => __awaiter(void 0, void 0, void 0, function* () {
    try {
        const file = req.file;
        if (!file) {
            return res.status(400).json({ message: 'No file uploaded.' });
        }
        const host = req.protocol + '://' + req.get('host');
        const publicUrl = `${host}/uploads/banners/${file.filename}`;
        return res.status(200).json({ message: 'Upload successful', url: publicUrl });
    }
    catch (err) {
        console.error('Upload banner error:', (err === null || err === void 0 ? void 0 : err.message) || err);
        return res.status(500).json({ message: 'Upload failed', error: err === null || err === void 0 ? void 0 : err.message });
    }
});
exports.uploadBanner = uploadBanner;
const uploadResume = (req, res) => __awaiter(void 0, void 0, void 0, function* () {
    try {
        const file = req.file;
        if (!file) {
            return res.status(400).json({ message: 'No file uploaded.' });
        }
        const host = req.protocol + '://' + req.get('host');
        const publicUrl = `${host}/uploads/resumes/${file.filename}`;
        return res.status(200).json({ message: 'Upload successful', url: publicUrl });
    }
    catch (err) {
        console.error('Upload resume error:', (err === null || err === void 0 ? void 0 : err.message) || err);
        return res.status(500).json({ message: 'Upload failed', error: err === null || err === void 0 ? void 0 : err.message });
    }
});
exports.uploadResume = uploadResume;
