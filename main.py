import cv2
import toimage
import os
import io
from PIL import Image

cap = cv2.VideoCapture(0)
chars = "鬱森冊花代日三二一丶"

try:
    while True:
        ret, frame = cap.read()
        if not ret:
            break

        # Convert OpenCV to Pillow format
        rgb_frame = cv2.cvtColor(frame, cv2.COLOR_BGR2RGB)
        pil_img = Image.fromarray(rgb_frame)

        img_buffer = io.BytesIO()
        pil_img.save(img_buffer, format="JPEG")
        img_buffer.seek(0)  # Reset pointer to the start

        ascii_frame = toimage.to_ascii(img_buffer, 100, chars)

        print("\033[H" + ascii_frame)

except KeyboardInterrupt:
    pass

cap.release()
cv2.destroyAllWindows()
