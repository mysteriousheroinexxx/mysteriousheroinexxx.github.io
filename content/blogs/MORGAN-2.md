---
title: "MORGAN: morganOS: 2. The first breath."
heading: "MORGAN: morganOS: 2. The first breath."
date: 2026-11-30
---

## Foreword

So, you fancy yourself to be an OS dev — Welcome to the Morgan temple.

First thing you should do is read this long list of warnings and get demotivated [os dev welcome page](https://wiki.osdev.org/Beginner_Mistakes).

You are a `Persistent one` if you are still continuing after reading that page. But that is what we need persistence, there are lots of warning in that page but let that not crush you as the only `real requirement` is persistence. So be prepared for your amazing OS wizard journey.

Every persistent journey needs a reason to exist. Mine is "To impress someone". What is yours ? Comment below.

Now let us pray for her majesty blessing and start our journey.

<div class="wiki-img-center">
    <img src="https://files.catbox.moe/uaw0g0.jpg" height="300">
    <div class="caption"><b>Morgan</b> — The Fairy Queen blessing be with us.</div>
</div>

---

<div class="warning">
This is not a polished tutorial series, I am learning OS dev as I am writing this blog. Since, making an OS is such lengthy task waiting for OS to finish before writing blog will do no good. Refer to the wiki as needed, treat wiki as an authorative source and please inform me of such contradictions.
</div>

## _start

This OS series is being written in `zig` version `0.17.0`. Since zig changes their API pretty fast, I will recommend you to follow the series using that compiler itself.

We will be writing a 64-bit kernel, using limine bootloader. We will not be writing our own bootloader. We will be developing this kernel on a Linux machine.

Before we get into writing our own kernel, there are few concepts that needs introduction.

**Target Triplet**: This refers to a three-part string which is used by compilers to identify the exact platform for which code is being built for.

**ELF**: Shorthand for Executable and Linkable format. This is the binary file format produced by compilers on UNIX-like OS.

Now we will see the code to write, I will try explain each part of code.

### kernel/main.zig

Starting with main.zig.

Line: 1-11
```zig
const c = @import("c");

export var limine_base_revision: [3]u64 align(8) linksection(".limine_requests") = .{
    0xf9562b2d5c95a6c8, 0x6a7b384944536bdc, 6,
};

export var framebuffer_request: c.limine_framebuffer_request linksection(".limine_requests") = .{
    .id = .{ 0xc7b1dd30df4c8b88, 0x0a82e883a194f07b, 0x9d5827dcd881dd75, 0xa3148604f6fab11b },
    .revision = 0,
    .response = null,
};
```

The module `c` contains the limine protocol header file. We are setting the base revision to `6`, first two numbers of the tuple represent *magic number* limine uses to identify the revision number.

Secondly we request the framebuffer from limine which limine has initialized for us already. The id is a tuple of magic numbers limine uses to identify the request. Revision number here is called "Request revision" this is different from base revision as it specifies which version of framebuffer we are asking for. Response is something limine will return which we are initializing to null for now.

Line: 13-15
```zig
export var limine_requests_start_marker: [4]u64 align(8) linksection(".limine_requests_start") = .{ 0xf6b8f4b39de7d1ae, 0xfab91a6940fcb9cf, 0x785c6ed015d3e316, 0x181e920a7852b9d9 };

export var limine_requests_start_end: [2]u64 align(8) linksection(".limine_requests_end") = .{ 0xadc0e0531bb10d03, 0x9572709f31764c62 };
```

These are 8-byte aligned markers which sets the boundaries for limine requests, request section should be between these *start* and *end* sections. I will later show you how to do that.
As you likely already guessed the tuple is filled with magic numbers.

Line: 17-28
```zig
fn fb_channel(value: u8, mask_size: u8, mask_shift: u8) u32 {
    const size: u6 = @intCast(mask_size);
    const shift: u6 = @intCast(mask_shift);
    const max = (@as(u64, 1) << size) - 1;
    const v: u64 = @intCast(value);
    const scaled = ((v * max) / 255);
    return @intCast(scaled << shift);
}

fn fb_pixel(fb: *c.limine_framebuffer, red: u8, green: u8, blue: u8) u32 {
    return fb_channel(red, fb.red_mask_size, fb.red_mask_shift) | fb_channel(green, fb.green_mask_size, fb.green_mask_shift) | fb_channel(blue, fb.blue_mask_size, fb.blue_mask_shift);
}
```
Our function `fb_channel` is a hardware agnostic channel packer, what it does is take a value(range: 0-255) and put it in the specified channel scaled to the format hardware understand.

`fb_pixel` just ORs all the channel to get the packed pixel format.

Line: 30-46
```zig
fn fb_pattern(fb: *c.limine_framebuffer) void {
    const address = fb.address orelse unreachable;
    const fb_ptr: [*]volatile u32 = @ptrCast(@alignCast(address));
    for (0..fb.height) |y| {
        for (0..fb.width) |x| {
            const nX: u8 = @intCast(x * 255 / fb.width);
            const nY: u8 = @intCast(y * 255 / fb.height);
            fb_ptr[y * (fb.pitch / 4) + x] = fb_pixel(fb, 0, nY, nX);
        }
    }
}

fn hcf() noreturn {
    while (true) {
        asm volatile ("hlt");
    }
}
```

Here in `fb_pattern` we first get the address of the memory location representing our framebuffer. If not found we raise unreachable as this should not happen normally.

We then convert the address into a pointer to 32-bit integers after aligining it to u32. It's volatile so that memory access actually happen.

We then iterate over row and column, scale the x and y to be between 0-255(8 bit) and then divide the pitch(number of bytes in row) with byte size of a pixel(4) to get the number of pixels in a row. Some math formula have us treat the matrix as 1d array and put a gradient of green and blue.

You can play around by making different gradient here.

`hcf` is an infinte loop with `htl` instruction which stops the program from further execution.

Line: 48-75
```zig
export fn kmain() callconv(.c) noreturn {
    const base_rev = @as(*const volatile u64, &limine_base_revision[2]).*;
    if (base_rev != 0) {
        hcf();
    }

    const response = @as(*const volatile @TypeOf(framebuffer_request.response), &framebuffer_request.response).*;

    if (response == null) {
        hcf();
    }

    const fb_response = response.*;

    if (fb_response.framebuffer_count == 0) {
        hcf();
    }

    for (0..fb_response.framebuffer_count) |i| {
        const framebuffer: *c.limine_framebuffer = fb_response.framebuffers[i];

        if ((framebuffer.memory_model != 1) or (framebuffer.bpp != 32)) {
            hcf();
        }
        fb_pattern(framebuffer);
    }
    hcf();
}
```

Here comes our kmain, we make it globally visible during link time, calling convention will be of c style (using callconv). The function will not be returning anything hence `noreturn`.

If limine supports the requested revsion base it overwrites it with 0. We confirm it's 0(otherwise hang).

We get the response of our framebuffer request, check it's not null, dereferences it confirm there is a monitor attatched. Iterate over the number of display we have, get the address of the display framebuffer, confirm that it's LIMINE_FRAMBUFFER_RGB by checking if the memory_model is 1 and then confirming that framebuffer is 4byte(32bit) per pixel(bpp).

If everything is good and all we run our draw function and draw our gradient.


### To be continued

---
<script src="https://giscus.app/client.js"
        data-repo="mysteriousheroinexxx/mysteriousheroinexxx.github.io"
        data-repo-id="R_kgDOVbbe0w"
        data-category="General"
        data-category-id="DIC_kwDOVbbe084DJ7X2"
        data-mapping="pathname"
        data-strict="0"
        data-reactions-enabled="1"
        data-emit-metadata="0"
        data-input-position="top"
        data-theme="cobalt"
        data-lang="en"
        crossorigin="anonymous"
        async>
</script>
