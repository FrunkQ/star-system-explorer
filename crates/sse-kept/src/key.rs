//! The key hash: a record streamed straight into SHA-256 through serde.
//!
//! The design (section 3.4) names canonical CBOR (`ContentHash::of`). A key is
//! never saved or compared across builds (the kernel stamp is in it), so it
//! needs only to be the same for the same record in one build. Streaming
//! skips building and sorting a CBOR tree for every ask, and takes a NaN
//! (canonical CBOR refuses one, and a world's record may carry one).
//!
//! Every value is written with a one-byte tag and, where it has a length, the
//! length first, so two different records cannot write the same bytes. A
//! float is written by its bits. Maps are written in the order serde gives
//! them: every map in the kernel is a `BTreeMap` (clippy refuses `HashMap`)
//! and `serde_json` is built without `preserve_order`, so that order is the
//! sorted order.

use serde::ser::{self, Serialize};
use sha2::{Digest, Sha256};
use std::fmt;

/// A key or a fingerprint: 32 bytes of SHA-256.
#[derive(Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub struct Key(pub [u8; 32]);

impl Key {
    pub fn hex(&self) -> String {
        sse_core::hash::to_hex(&self.0)
    }
}

impl fmt::Debug for Key {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "Key({})", &self.hex()[..16])
    }
}

impl fmt::Display for Key {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(&self.hex())
    }
}

impl Serialize for Key {
    fn serialize<S: ser::Serializer>(&self, s: S) -> Result<S::Ok, S::Error> {
        s.serialize_str(&self.hex())
    }
}

/// A running key: write values into it, then [`Hashing::finish`].
pub struct Hashing {
    sha: Sha256,
    /// Bytes written, the measure [`crate::by_serde`] gives a result's size by.
    pub(crate) written: usize,
}

impl Hashing {
    pub fn new(domain: &str) -> Self {
        let mut h = Hashing {
            sha: Sha256::new(),
            written: 0,
        };
        h.text(domain);
        h
    }

    fn raw(&mut self, b: &[u8]) {
        self.sha.update(b);
        self.written += b.len();
    }

    fn tag(&mut self, t: u8) {
        self.raw(&[t]);
    }

    fn len(&mut self, n: usize) {
        self.raw(&(n as u64).to_le_bytes());
    }

    /// A text with its length.
    pub fn text(&mut self, s: &str) {
        self.tag(b's');
        self.len(s.len());
        self.raw(s.as_bytes());
    }

    /// Plain bytes with their length.
    pub fn bytes(&mut self, b: &[u8]) {
        self.tag(b'b');
        self.len(b.len());
        self.raw(b);
    }

    /// Any serialisable value. Fails only if its own `Serialize` fails.
    pub fn value<T: Serialize + ?Sized>(&mut self, v: &T) -> Result<(), Error> {
        v.serialize(&mut *self)
    }

    pub fn finish(self) -> Key {
        Key(self.sha.finalize().into())
    }
}

/// A value whose `Serialize` refused (a custom error from the type itself).
#[derive(Debug)]
pub struct Error(pub String);

impl fmt::Display for Error {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(&self.0)
    }
}

impl std::error::Error for Error {}

impl ser::Error for Error {
    fn custom<T: fmt::Display>(msg: T) -> Self {
        Error(msg.to_string())
    }
}

type R = Result<(), Error>;

impl<'a> ser::Serializer for &'a mut Hashing {
    type Ok = ();
    type Error = Error;
    type SerializeSeq = Seq<'a>;
    type SerializeTuple = Seq<'a>;
    type SerializeTupleStruct = Seq<'a>;
    type SerializeTupleVariant = Seq<'a>;
    type SerializeMap = Seq<'a>;
    type SerializeStruct = Seq<'a>;
    type SerializeStructVariant = Seq<'a>;

    fn serialize_bool(self, v: bool) -> R {
        self.tag(if v { b'T' } else { b'F' });
        Ok(())
    }
    fn serialize_i8(self, v: i8) -> R {
        self.serialize_i64(v as i64)
    }
    fn serialize_i16(self, v: i16) -> R {
        self.serialize_i64(v as i64)
    }
    fn serialize_i32(self, v: i32) -> R {
        self.serialize_i64(v as i64)
    }
    fn serialize_i64(self, v: i64) -> R {
        self.tag(b'i');
        self.raw(&v.to_le_bytes());
        Ok(())
    }
    fn serialize_i128(self, v: i128) -> R {
        self.tag(b'I');
        self.raw(&v.to_le_bytes());
        Ok(())
    }
    fn serialize_u8(self, v: u8) -> R {
        self.serialize_u64(v as u64)
    }
    fn serialize_u16(self, v: u16) -> R {
        self.serialize_u64(v as u64)
    }
    fn serialize_u32(self, v: u32) -> R {
        self.serialize_u64(v as u64)
    }
    fn serialize_u64(self, v: u64) -> R {
        self.tag(b'u');
        self.raw(&v.to_le_bytes());
        Ok(())
    }
    fn serialize_u128(self, v: u128) -> R {
        self.tag(b'U');
        self.raw(&v.to_le_bytes());
        Ok(())
    }
    fn serialize_f32(self, v: f32) -> R {
        self.serialize_f64(v as f64)
    }
    fn serialize_f64(self, v: f64) -> R {
        self.tag(b'f');
        self.raw(&v.to_bits().to_le_bytes());
        Ok(())
    }
    fn serialize_char(self, v: char) -> R {
        self.tag(b'c');
        self.raw(&(v as u32).to_le_bytes());
        Ok(())
    }
    fn serialize_str(self, v: &str) -> R {
        self.text(v);
        Ok(())
    }
    fn serialize_bytes(self, v: &[u8]) -> R {
        self.bytes(v);
        Ok(())
    }
    fn serialize_none(self) -> R {
        self.tag(b'n');
        Ok(())
    }
    fn serialize_some<T: Serialize + ?Sized>(self, v: &T) -> R {
        self.tag(b'y');
        v.serialize(self)
    }
    fn serialize_unit(self) -> R {
        self.tag(b'0');
        Ok(())
    }
    fn serialize_unit_struct(self, name: &'static str) -> R {
        self.tag(b'1');
        self.text(name);
        Ok(())
    }
    fn serialize_unit_variant(self, _: &'static str, i: u32, variant: &'static str) -> R {
        self.tag(b'v');
        self.raw(&i.to_le_bytes());
        self.text(variant);
        Ok(())
    }
    fn serialize_newtype_struct<T: Serialize + ?Sized>(self, name: &'static str, v: &T) -> R {
        self.tag(b'w');
        self.text(name);
        v.serialize(self)
    }
    fn serialize_newtype_variant<T: Serialize + ?Sized>(
        self,
        _: &'static str,
        i: u32,
        variant: &'static str,
        v: &T,
    ) -> R {
        self.tag(b'V');
        self.raw(&i.to_le_bytes());
        self.text(variant);
        v.serialize(self)
    }
    fn serialize_seq(self, len: Option<usize>) -> Result<Seq<'a>, Error> {
        Seq::open(self, b'[', len)
    }
    fn serialize_tuple(self, len: usize) -> Result<Seq<'a>, Error> {
        Seq::open(self, b'(', Some(len))
    }
    fn serialize_tuple_struct(self, name: &'static str, len: usize) -> Result<Seq<'a>, Error> {
        self.tag(b'S');
        self.text(name);
        Seq::open(self, b'(', Some(len))
    }
    fn serialize_tuple_variant(
        self,
        _: &'static str,
        i: u32,
        variant: &'static str,
        len: usize,
    ) -> Result<Seq<'a>, Error> {
        self.tag(b'V');
        self.raw(&i.to_le_bytes());
        self.text(variant);
        Seq::open(self, b'(', Some(len))
    }
    fn serialize_map(self, len: Option<usize>) -> Result<Seq<'a>, Error> {
        Seq::open(self, b'{', len)
    }
    fn serialize_struct(self, name: &'static str, len: usize) -> Result<Seq<'a>, Error> {
        self.tag(b'S');
        self.text(name);
        Seq::open(self, b'<', Some(len))
    }
    fn serialize_struct_variant(
        self,
        _: &'static str,
        i: u32,
        variant: &'static str,
        len: usize,
    ) -> Result<Seq<'a>, Error> {
        self.tag(b'V');
        self.raw(&i.to_le_bytes());
        self.text(variant);
        Seq::open(self, b'<', Some(len))
    }
}

/// A sequence, map or struct being written. A length serde does not know
/// ahead is written as an end mark instead, with the count of items.
pub struct Seq<'a> {
    h: &'a mut Hashing,
    known: bool,
    count: usize,
}

impl<'a> Seq<'a> {
    fn open(h: &'a mut Hashing, tag: u8, len: Option<usize>) -> Result<Self, Error> {
        h.tag(tag);
        match len {
            Some(n) => {
                h.tag(b'#');
                h.len(n);
            }
            None => h.tag(b'?'),
        }
        Ok(Seq {
            h,
            known: len.is_some(),
            count: 0,
        })
    }

    fn item<T: Serialize + ?Sized>(&mut self, v: &T) -> R {
        self.count += 1;
        v.serialize(&mut *self.h)
    }

    fn close(self) -> R {
        if !self.known {
            self.h.tag(b'.');
            self.h.len(self.count);
        }
        Ok(())
    }
}

impl ser::SerializeSeq for Seq<'_> {
    type Ok = ();
    type Error = Error;
    fn serialize_element<T: Serialize + ?Sized>(&mut self, v: &T) -> R {
        self.item(v)
    }
    fn end(self) -> R {
        self.close()
    }
}

impl ser::SerializeTuple for Seq<'_> {
    type Ok = ();
    type Error = Error;
    fn serialize_element<T: Serialize + ?Sized>(&mut self, v: &T) -> R {
        self.item(v)
    }
    fn end(self) -> R {
        self.close()
    }
}

impl ser::SerializeTupleStruct for Seq<'_> {
    type Ok = ();
    type Error = Error;
    fn serialize_field<T: Serialize + ?Sized>(&mut self, v: &T) -> R {
        self.item(v)
    }
    fn end(self) -> R {
        self.close()
    }
}

impl ser::SerializeTupleVariant for Seq<'_> {
    type Ok = ();
    type Error = Error;
    fn serialize_field<T: Serialize + ?Sized>(&mut self, v: &T) -> R {
        self.item(v)
    }
    fn end(self) -> R {
        self.close()
    }
}

impl ser::SerializeMap for Seq<'_> {
    type Ok = ();
    type Error = Error;
    fn serialize_key<T: Serialize + ?Sized>(&mut self, k: &T) -> R {
        self.h.tag(b'k');
        self.item(k)
    }
    fn serialize_value<T: Serialize + ?Sized>(&mut self, v: &T) -> R {
        v.serialize(&mut *self.h)
    }
    fn end(self) -> R {
        self.close()
    }
}

impl ser::SerializeStruct for Seq<'_> {
    type Ok = ();
    type Error = Error;
    fn serialize_field<T: Serialize + ?Sized>(&mut self, name: &'static str, v: &T) -> R {
        self.h.text(name);
        self.item(v)
    }
    fn skip_field(&mut self, name: &'static str) -> R {
        // A skipped field still counts: `None` skipped and `None` written are
        // different records only if the type says so, and both say "absent".
        self.h.tag(b'_');
        self.h.text(name);
        Ok(())
    }
    fn end(self) -> R {
        self.close()
    }
}

impl ser::SerializeStructVariant for Seq<'_> {
    type Ok = ();
    type Error = Error;
    fn serialize_field<T: Serialize + ?Sized>(&mut self, name: &'static str, v: &T) -> R {
        self.h.text(name);
        self.item(v)
    }
    fn skip_field(&mut self, name: &'static str) -> R {
        self.h.tag(b'_');
        self.h.text(name);
        Ok(())
    }
    fn end(self) -> R {
        self.close()
    }
}
